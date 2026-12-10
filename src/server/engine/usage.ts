import { sql } from "../db";
import { env } from "../env";
import { localDateKey } from "../time";
import type { Project } from "../projects";
import { notifyOwner } from "./notify";

export function usageDay(p: Pick<Project, "timezone">, at = new Date()) {
  return localDateKey(at, p.timezone || "Asia/Almaty");
}

export function quotaFor(p: Pick<Project, "own_api_key_enc">): number | null {
  // Owners who bring their own API key have no platform quota.
  return p.own_api_key_enc ? null : env.dailyQuota;
}

export type BlockReason = "kill_switch" | "project_paused" | "ai_disabled" | "quota";

/** Why AI replies are blocked right now (or null if allowed). Does not reserve quota. */
export function blockReason(p: Project): BlockReason | null {
  if (env.killSwitch) return "kill_switch";
  if (p.status !== "active") return "project_paused";
  if (!p.ai_enabled) return "ai_disabled";
  return null;
}

/**
 * Atomically reserve one AI reply from today's quota.
 * Returns false when the quota is exhausted (and alerts the owner once per day).
 */
export async function reserveReply(p: Project): Promise<boolean> {
  const day = usageDay(p);
  const quota = quotaFor(p);
  if (quota === null) {
    await sql`INSERT INTO usage_counters (project_id, day, ai_replies) VALUES (${p.id}, ${day}, 1)
      ON CONFLICT (project_id, day) DO UPDATE SET ai_replies = usage_counters.ai_replies + 1`;
    return true;
  }
  const rows = await sql`
    INSERT INTO usage_counters (project_id, day, ai_replies) VALUES (${p.id}, ${day}, 1)
    ON CONFLICT (project_id, day) DO UPDATE SET ai_replies = usage_counters.ai_replies + 1
    WHERE usage_counters.ai_replies < ${quota}
    RETURNING ai_replies`;
  if (rows.length && quota > 0) return true;
  const alerted = await sql`UPDATE usage_counters SET limit_alert_sent = true
    WHERE project_id = ${p.id} AND day = ${day} AND NOT limit_alert_sent RETURNING 1`;
  if (alerted.length) await notifyOwner(p.id, "limit", { limit: quota });
  return false;
}

export async function refundReply(p: Project) {
  await sql`UPDATE usage_counters SET ai_replies = GREATEST(ai_replies - 1, 0) WHERE project_id = ${p.id} AND day = ${usageDay(p)}`;
}

export async function recordTokens(p: Project, tokensIn: number, tokensOut: number, cost: number) {
  await sql`UPDATE usage_counters SET tokens_in = tokens_in + ${tokensIn}, tokens_out = tokens_out + ${tokensOut}, cost_usd = cost_usd + ${cost}
    WHERE project_id = ${p.id} AND day = ${usageDay(p)}`;
}

export async function usageToday(p: Project) {
  const [r] = await sql`SELECT ai_replies FROM usage_counters WHERE project_id = ${p.id} AND day = ${usageDay(p)}`;
  return { used: r?.ai_replies ?? 0, quota: quotaFor(p) };
}
