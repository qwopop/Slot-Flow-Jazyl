import { z } from "zod";
import { sql } from "../db";

/** Acquisition funnel and pricing intent (#38, #39). Anonymous by design: a random browser id and a project id, never a customer. */

const FUNNEL_STEPS = ["landing_view", "bot_created", "channel_connected", "first_customer_reply", "active_d1", "active_d3", "active_d7"] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];
const PLANS = ["free", "pro", "business", "agency"] as const;
const PAID_PLANS = ["pro", "business", "agency"] as const;

const utmValue = z.string().trim().max(100).regex(/^[\w.\-~+ :/]*$/, "invalid characters");
export const attributionSchema = z.object({
  visitorId: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/).optional(),
  utm: z.object({ source: utmValue.optional(), medium: utmValue.optional(), campaign: utmValue.optional() }).optional(),
});
export type Attribution = z.infer<typeof attributionSchema>;

export const eventSchema = attributionSchema.extend({
  event: z.enum(["landing_view", "pricing_click"]),
  plan: z.enum(PLANS).optional(),
});
export const pilotSchema = attributionSchema.extend({
  plan: z.enum(PAID_PLANS),
  contact: z.string().trim().min(3).max(200),
});

const clean = (v?: string) => (v ? v : null);

/** A browser event: landing view or a click on a pricing plan. */
export async function recordBrowserEvent(input: z.infer<typeof eventSchema>) {
  await sql`INSERT INTO funnel_events (event, visitor_id, plan, utm_source, utm_medium, utm_campaign)
    VALUES (${input.event}, ${input.visitorId ?? null}, ${input.event === "pricing_click" ? (input.plan ?? null) : null},
      ${clean(input.utm?.source)}, ${clean(input.utm?.medium)}, ${clean(input.utm?.campaign)})`;
}

export async function recordPilotRequest(input: z.infer<typeof pilotSchema>) {
  await sql`INSERT INTO pilot_requests (plan, contact, visitor_id, utm_source, utm_medium, utm_campaign)
    VALUES (${input.plan}, ${input.contact}, ${input.visitorId ?? null}, ${clean(input.utm?.source)}, ${clean(input.utm?.medium)}, ${clean(input.utm?.campaign)})`;
}

/** A milestone of one bot, recorded once (the second call is a no-op). Never throws: measuring must not break a reply or a sign-up. */
export async function recordProjectEvent(projectId: string, event: FunnelStep, attribution?: Attribution) {
  try {
    await sql`INSERT INTO funnel_events (event, project_id, visitor_id, utm_source, utm_medium, utm_campaign)
      VALUES (${event}, ${projectId}, ${attribution?.visitorId ?? null}, ${clean(attribution?.utm?.source)}, ${clean(attribution?.utm?.medium)}, ${clean(attribution?.utm?.campaign)})
      ON CONFLICT DO NOTHING`;
  } catch {
    /* analytics only */
  }
}

/** The funnel's "aha": the bot answered a customer on a real channel (the dashboard test chat and the landing demo do not count). */
export async function recordFirstReply(projectId: string, mode: string, channel: { type: string } | null) {
  if (mode !== "reply" || !channel || channel.type === "test" || channel.type === "demo") return;
  await recordProjectEvent(projectId, "first_customer_reply");
}

/**
 * Day-N activity: the bot answered a real customer (not the test chat or the demo) during the 24 hours that start N days
 * after it was created. Written once the window is over, so the event exists exactly when the answer is known.
 */
export async function recordActivityEvents() {
  let inserted = 0;
  for (const day of [1, 3, 7]) {
    const rows = await sql`
      INSERT INTO funnel_events (event, project_id)
      SELECT ${`active_d${day}`}, p.id FROM projects p
      WHERE p.created_at + make_interval(days => ${day + 1}) <= now()
        AND EXISTS (
          SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id
          WHERE m.project_id = p.id AND m.direction = 'in' AND c.channel NOT IN ('test', 'demo')
            AND m.created_at >= p.created_at + make_interval(days => ${day})
            AND m.created_at < p.created_at + make_interval(days => ${day + 1}))
      ON CONFLICT DO NOTHING RETURNING 1`;
    inserted += rows.length;
  }
  return inserted;
}

export interface FunnelReport {
  since: string;
  steps: { step: FunnelStep; count: number; ofPrevious: number | null; ofLanding: number | null }[];
  bySource: { source: string; counts: Record<FunnelStep, number>; landingToBot: number | null }[];
  intent: { plan: string; source: string; clicks: number; visitors: number; pilotRequests: number }[];
}

const ratio = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

/** Conversion per step and per UTM source, plus pricing intent per plan and source. Landing views count distinct browsers, the rest count bots. */
export async function funnelReport(since = new Date(0)): Promise<FunnelReport> {
  const rows = await sql`
    WITH src AS (SELECT project_id, COALESCE(utm_source, 'direct') AS source FROM funnel_events WHERE event = 'bot_created')
    SELECT COALESCE(s.source, e.utm_source, 'direct') AS source, e.event,
      count(DISTINCT COALESCE(e.visitor_id, e.project_id::text, e.id::text))::int AS n
    FROM funnel_events e LEFT JOIN src s ON s.project_id = e.project_id
    WHERE e.created_at >= ${since} AND e.event <> 'pricing_click'
    GROUP BY 1, 2`;
  const total = Object.fromEntries(FUNNEL_STEPS.map((s) => [s, 0])) as Record<FunnelStep, number>;
  const per = new Map<string, Record<FunnelStep, number>>();
  for (const r of rows) {
    const step = r.event as FunnelStep;
    if (!per.has(r.source)) per.set(r.source, Object.fromEntries(FUNNEL_STEPS.map((s) => [s, 0])) as Record<FunnelStep, number>);
    per.get(r.source)![step] += r.n;
    total[step] += r.n;
  }
  const steps = FUNNEL_STEPS.map((step, i) => ({
    step,
    count: total[step],
    ofPrevious: i === 0 ? null : ratio(total[step], total[FUNNEL_STEPS[i - 1]]),
    ofLanding: i === 0 ? null : ratio(total[step], total.landing_view),
  }));
  const bySource = [...per.entries()]
    .map(([source, counts]) => ({ source, counts, landingToBot: ratio(counts.bot_created, counts.landing_view) }))
    .sort((a, b) => b.counts.landing_view + b.counts.bot_created - (a.counts.landing_view + a.counts.bot_created));
  const intent = await sql`
    WITH c AS (SELECT plan, COALESCE(utm_source, 'direct') AS source, count(*)::int AS clicks, count(DISTINCT visitor_id)::int AS visitors
      FROM funnel_events WHERE event = 'pricing_click' AND created_at >= ${since} AND plan IS NOT NULL GROUP BY 1, 2),
    p AS (SELECT plan, COALESCE(utm_source, 'direct') AS source, count(*)::int AS pilots FROM pilot_requests WHERE created_at >= ${since} GROUP BY 1, 2)
    SELECT COALESCE(c.plan, p.plan) AS plan, COALESCE(c.source, p.source) AS source, COALESCE(c.clicks, 0) AS clicks,
      COALESCE(c.visitors, 0) AS visitors, COALESCE(p.pilots, 0) AS pilots
    FROM c FULL JOIN p ON p.plan = c.plan AND p.source = c.source ORDER BY 1, 3 DESC`;
  return {
    since: since.toISOString(),
    steps,
    bySource,
    intent: intent.map((r) => ({ plan: r.plan, source: r.source, clicks: r.clicks, visitors: r.visitors, pilotRequests: r.pilots })),
  };
}
