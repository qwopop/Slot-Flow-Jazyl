import { sql } from "../db";
import type { Project } from "../projects";

/**
 * Longest gap that still counts as the bot answering a customer message (#280).
 * Meta does not deliver the owner's own replies from the native app, so without a cap
 * a customer message the owner answered there would pair with a bot reply hours later.
 */
const BOT_RESPONSE_WINDOW_SECONDS = 24 * 3600;

/** Per-project analytics for the dashboard (excludes the test chat). */
export async function projectAnalytics(p: Project, days = 30) {
  const tz = p.timezone || "Asia/Almaty";
  const since = new Date(Date.now() - days * 86400000);
  const perDay = await sql`
    SELECT to_char(date_trunc('day', m.created_at AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS day,
      count(*) FILTER (WHERE m.direction = 'in')::int AS incoming,
      count(*) FILTER (WHERE m.direction = 'out' AND m.sender = 'bot')::int AS bot,
      count(*) FILTER (WHERE m.direction = 'out' AND m.sender = 'owner')::int AS owner,
      count(*) FILTER (WHERE m.direction = 'in' AND (extract(hour FROM m.created_at AT TIME ZONE ${tz}) >= 20 OR extract(hour FROM m.created_at AT TIME ZONE ${tz}) < 9))::int AS night,
      COALESCE(sum(m.cost_usd), 0)::float AS cost
    FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE m.project_id = ${p.id} AND NOT c.is_test AND m.created_at >= ${since}
    GROUP BY 1 ORDER BY 1`;
  const [totals] = await sql`
    SELECT
      count(*) FILTER (WHERE m.direction = 'in')::int AS incoming,
      count(*) FILTER (WHERE m.direction = 'out' AND m.sender = 'bot')::int AS bot,
      count(*) FILTER (WHERE m.direction = 'out' AND m.is_followup)::int AS followups,
      count(*) FILTER (WHERE m.direction = 'in' AND (extract(hour FROM m.created_at AT TIME ZONE ${tz}) >= 20 OR extract(hour FROM m.created_at AT TIME ZONE ${tz}) < 9))::int AS night,
      COALESCE(sum(m.cost_usd), 0)::float AS cost,
      count(DISTINCT m.conversation_id)::int AS conversations
    FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE m.project_id = ${p.id} AND NOT c.is_test AND m.created_at >= ${since}`;
  const [resp] = await sql`
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY w) AS median, avg(w) AS avg FROM (
      SELECT extract(epoch FROM (o.created_at - i.created_at)) AS w
      FROM messages i
      JOIN LATERAL (SELECT created_at FROM messages o WHERE o.conversation_id = i.conversation_id AND o.direction = 'out' AND o.created_at > i.created_at ORDER BY o.created_at LIMIT 1) o ON true
      JOIN conversations c ON c.id = i.conversation_id
      WHERE i.project_id = ${p.id} AND i.direction = 'in' AND NOT c.is_test AND i.created_at >= ${since}
    ) t`;
  // Bot-only response time (#280): the next outbound message must be a non-follow-up bot reply within the window;
  // a customer message answered first by someone else, or not answered in time, counts toward neither figure.
  const [botResp] = await sql`
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY w) AS median, percentile_cont(0.9) WITHIN GROUP (ORDER BY w) AS p90 FROM (
      SELECT extract(epoch FROM (o.created_at - i.created_at)) AS w
      FROM messages i
      JOIN LATERAL (SELECT created_at, sender, is_followup FROM messages o WHERE o.conversation_id = i.conversation_id AND o.direction = 'out' AND o.created_at > i.created_at ORDER BY o.created_at LIMIT 1) o ON true
      JOIN conversations c ON c.id = i.conversation_id
      WHERE i.project_id = ${p.id} AND i.direction = 'in' AND NOT c.is_test AND i.created_at >= ${since}
        AND o.sender = 'bot' AND NOT o.is_followup
        AND o.created_at - i.created_at <= make_interval(secs => ${BOT_RESPONSE_WINDOW_SECONDS})
    ) t`;
  const [leads] = await sql`SELECT count(*)::int AS n FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id
    WHERE l.project_id = ${p.id} AND l.created_at >= ${since} AND NOT COALESCE(c.is_test, false)`;
  const [bookings] = await sql`SELECT count(*)::int AS n FROM bookings WHERE project_id = ${p.id} AND created_at >= ${since} AND status = 'confirmed'`;
  const [handoffs] = await sql`SELECT count(*)::int AS n FROM conversations WHERE project_id = ${p.id} AND NOT is_test AND handoff_reason IS NOT NULL AND last_message_at >= ${since}`;
  // Night conversations (same night-hour rule as totals.night) and how many got a non-follow-up bot reply after the first night inbound.
  const [nr] = await sql`
    WITH night AS (
      SELECT m.conversation_id, min(m.created_at) AS first_at
      FROM messages m JOIN conversations c ON c.id = m.conversation_id
      WHERE m.project_id = ${p.id} AND NOT c.is_test AND m.created_at >= ${since} AND m.direction = 'in'
        AND (extract(hour FROM m.created_at AT TIME ZONE ${tz}) >= 20 OR extract(hour FROM m.created_at AT TIME ZONE ${tz}) < 9)
      GROUP BY m.conversation_id
    )
    SELECT count(*)::int AS conversations,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM messages o WHERE o.conversation_id = n.conversation_id AND o.created_at > n.first_at
          AND o.direction = 'out' AND o.sender = 'bot' AND NOT o.is_followup
      ))::int AS answered
    FROM night n`;
  const nightReplies = {
    conversations: nr.conversations as number,
    answered: nr.answered as number,
    share: nr.conversations > 0 ? Math.round((100 * nr.answered) / nr.conversations) : null,
  };
  const leadsPerDay = await sql`SELECT to_char(date_trunc('day', created_at AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS day, count(*)::int AS n
    FROM leads WHERE project_id = ${p.id} AND created_at >= ${since} GROUP BY 1 ORDER BY 1`;
  return {
    days,
    totals: {
      ...totals,
      leads: leads.n,
      bookings: bookings.n,
      handoffs: handoffs.n,
      medianResponseSeconds: resp?.median != null ? Math.round(Number(resp.median)) : null,
      avgResponseSeconds: resp?.avg != null ? Math.round(Number(resp.avg)) : null,
      botMedianResponseSeconds: botResp?.median != null ? Math.round(Number(botResp.median)) : null,
      botP90ResponseSeconds: botResp?.p90 != null ? Math.round(Number(botResp.p90)) : null,
    },
    nightReplies,
    perDay,
    leadsPerDay,
  };
}

export async function usageHistory(p: Project, days = 30) {
  return sql`SELECT to_char(day, 'YYYY-MM-DD') AS day, ai_replies, tokens_in::int, tokens_out::int, cost_usd::float
    FROM usage_counters WHERE project_id = ${p.id} AND day >= (now() - make_interval(days => ${days}))::date ORDER BY day`;
}

export async function usageByConversation(p: Project, days = 7) {
  return sql`SELECT c.id, cu.name, cu.username, c.channel, count(*)::int AS replies, COALESCE(sum(m.cost_usd),0)::float AS cost
    FROM messages m JOIN conversations c ON c.id = m.conversation_id JOIN customers cu ON cu.id = c.customer_id
    WHERE m.project_id = ${p.id} AND m.sender = 'bot' AND m.created_at > now() - make_interval(days => ${days})
    GROUP BY c.id, cu.name, cu.username, c.channel ORDER BY replies DESC LIMIT 20`;
}
