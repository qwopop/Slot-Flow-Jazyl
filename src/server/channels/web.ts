import { z } from "zod";
import { hashIp, randomSecret } from "../crypto";
import { sql } from "../db";
import { env } from "../env";
import { ingest } from "../engine/pipeline";
import { HttpError } from "../http";
import { audit, getProject } from "../projects";
import { rateLimit } from "../ratelimit";

/** Website chat widget: the visitor's browser talks to /api/widget/<public key>; replies are read back by polling. */

export const SESSION_RE = /^[a-zA-Z0-9_-]{16,64}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const widgetConfigSchema = z.object({
  title: z.string().trim().max(60).optional(),
  greeting: z.string().trim().max(300).optional(),
  color: z.string().regex(COLOR_RE).optional(),
  position: z.enum(["right", "left"]).optional(),
});
export type WidgetConfig = z.infer<typeof widgetConfigSchema>;

export const messageSchema = z.object({ session: z.string().regex(SESSION_RE), text: z.string().trim().min(1).max(1000).refine((t) => !t.includes("\u0000"), "invalid characters") }); // NUL cannot be stored in Postgres text (#20)

function cleanConfig(c: WidgetConfig): WidgetConfig {
  const out: WidgetConfig = {};
  if (c.title) out.title = c.title;
  if (c.greeting) out.greeting = c.greeting;
  if (c.color) out.color = c.color.toLowerCase();
  if (c.position) out.position = c.position;
  return out;
}

function embedSnippet(publicKey: string) {
  return `<script src="${env.appUrl}/widget.js" data-key="${publicKey}" async></script>`;
}

/** Create the project's website channel (or return the existing one). */
export async function enableWebChannel(projectId: string) {
  const [existing] = await sql`SELECT id, public_key, config FROM channels WHERE project_id = ${projectId} AND type = 'web'`;
  if (existing) return existing as { id: string; public_key: string; config: WidgetConfig };
  const [c] = await sql`INSERT INTO channels (project_id, type, public_key, external_name) VALUES (${projectId}, 'web', ${randomSecret(18)}, 'website') RETURNING id, public_key, config`;
  await audit(projectId, "owner", "channel.web.enabled");
  return c as { id: string; public_key: string; config: WidgetConfig };
}

export async function disableWebChannel(projectId: string) {
  await sql`DELETE FROM channels WHERE project_id = ${projectId} AND type = 'web'`;
  await audit(projectId, "owner", "channel.web.disabled");
}

export async function saveWebConfig(projectId: string, config: WidgetConfig) {
  const r = await sql`UPDATE channels SET config = ${sql.json(cleanConfig(config))}::jsonb WHERE project_id = ${projectId} AND type = 'web' RETURNING id`;
  if (!r.length) throw new HttpError(404, "not_found");
  return { ok: true };
}

export async function webChannelInfo(projectId: string) {
  const [c] = await sql`SELECT public_key, config FROM channels WHERE project_id = ${projectId} AND type = 'web'`;
  if (!c) return { enabled: false as const };
  return { enabled: true as const, public_key: c.public_key as string, config: c.config as WidgetConfig, snippet: embedSnippet(c.public_key), app_url: env.appUrl };
}

async function channelByKey(key: string) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) throw new HttpError(404, "not_found");
  const [c] = await sql`SELECT id, project_id, config, status FROM channels WHERE type = 'web' AND public_key = ${key}`;
  if (!c || c.status === "disabled") throw new HttpError(404, "not_found");
  return c as { id: string; project_id: string; config: WidgetConfig; status: string };
}

/** Public settings the widget needs to draw itself. */
export async function widgetPublicConfig(key: string) {
  const ch = await channelByKey(key);
  const p = await getProject(ch.project_id);
  if (!p) throw new HttpError(404, "not_found");
  return {
    title: ch.config.title || p.name,
    greeting: ch.config.greeting || null,
    color: ch.config.color || "#0f7b63",
    position: ch.config.position || "right",
    locale: p.ui_language,
    active: p.status === "active" && p.ai_enabled,
    /** False for agency white-label bots (#216): the widget then shows no "Made with SlotFlow". */
    branding: !p.hide_branding,
  };
}

export async function widgetSend(key: string, ip: string, input: z.infer<typeof messageSchema>) {
  const ch = await channelByKey(key);
  const rl = await rateLimit(`widget-ip:${hashIp(ip)}`, 40, 60);
  if (!rl.ok) throw new HttpError(429, "rate_limited");
  if (env.killSwitch) throw new HttpError(503, "paused");
  const r = await ingest(
    {
      projectId: ch.project_id,
      channelId: ch.id,
      channel: "web",
      customerExternalId: `web:${input.session}`,
      type: "text",
      content: input.text,
      timestamp: new Date(),
    },
    { debounceSeconds: Math.min(env.debounceSeconds, 1) }, // web visitors expect a quick answer
  );
  if (r.status === "rate_limited") throw new HttpError(429, "rate_limited");
  await sql`UPDATE channels SET last_event_at = now() WHERE id = ${ch.id}`;
  return { status: r.status };
}

interface WidgetMessage {
  id: string;
  role: "visitor" | "agent";
  text: string;
  at: string;
}

/** Messages of one visitor's conversation, optionally only those newer than `after` (ISO time). */
export async function widgetMessages(key: string, ip: string, session: string, after?: string) {
  const ch = await channelByKey(key);
  const rl = await rateLimit(`widget-poll:${hashIp(ip)}`, 240, 60);
  if (!rl.ok) throw new HttpError(429, "rate_limited");
  const afterDate = after && !Number.isNaN(Date.parse(after)) ? new Date(after) : null;
  const rows = await sql`
    SELECT m.id, m.direction, m.content, m.created_at, c.mode
    FROM customers cu
    JOIN conversations c ON c.customer_id = cu.id
    JOIN messages m ON m.conversation_id = c.id
    WHERE cu.project_id = ${ch.project_id} AND cu.channel = 'web' AND cu.external_id = ${`web:${session}`}
      AND m.type = 'text' ${afterDate ? sql`AND m.created_at > ${afterDate}` : sql``}
    ORDER BY m.created_at ASC, m.id ASC
    LIMIT 200`;
  const messages: WidgetMessage[] = rows.map((r) => ({ id: r.id, role: r.direction === "in" ? "visitor" : "agent", text: r.content, at: new Date(r.created_at).toISOString() }));
  // "typing" = the last message is the visitor's and nobody has answered yet (and a human has not taken over).
  const [last] = await sql`
    SELECT m.direction, c.mode FROM customers cu JOIN conversations c ON c.customer_id = cu.id JOIN messages m ON m.conversation_id = c.id
    WHERE cu.project_id = ${ch.project_id} AND cu.channel = 'web' AND cu.external_id = ${`web:${session}`}
    ORDER BY m.created_at DESC LIMIT 1`;
  return { messages, waiting: !!last && last.direction === "in" && last.mode !== "human" };
}
