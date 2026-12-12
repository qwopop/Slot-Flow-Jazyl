import { sql } from "../db";
import { cleanupRateLimits } from "../ratelimit";
import { recordActivityEvents } from "./funnel";
import { notifyOwner } from "./notify";

const INACTIVITY_DAYS = 90;
const WARNING_DAYS_BEFORE = 7;

/**
 * Abuse control for a free anonymous service: bots without activity for 90 days are deleted.
 * A warning (dashboard banner + Telegram notification) is issued 7 days before deletion.
 */
export async function processInactiveProjects(now = new Date()) {
  const warnBefore = new Date(now.getTime() - (INACTIVITY_DAYS - WARNING_DAYS_BEFORE) * 86400000);
  const deleteBefore = new Date(now.getTime() - INACTIVITY_DAYS * 86400000);
  const warned = await sql`UPDATE projects SET inactivity_warned_at = ${now}
    WHERE last_activity_at < ${warnBefore} AND inactivity_warned_at IS NULL RETURNING id`;
  for (const p of warned) await notifyOwner(p.id, "inactive", {});
  const deleted = await sql`DELETE FROM projects
    WHERE last_activity_at < ${deleteBefore} AND inactivity_warned_at IS NOT NULL
      AND inactivity_warned_at < ${new Date(now.getTime() - (WARNING_DAYS_BEFORE - 1) * 86400000)}
    RETURNING id`;
  return { warned: warned.length, deleted: deleted.length };
}

export async function housekeeping() {
  await cleanupRateLimits();
  await recordActivityEvents();
  await sql`DELETE FROM jobs WHERE status = 'done' AND created_at < now() - interval '3 days'`;
  await sql`DELETE FROM jobs WHERE status = 'failed' AND created_at < now() - interval '30 days'`;
  await sql`DELETE FROM pending_confirmations WHERE expires_at < now() - interval '1 day'`;
  // Landing-page demo conversations are kept for 2 days only.
  await sql`DELETE FROM conversations WHERE channel = 'demo' AND created_at < now() - interval '2 days'`;
}
