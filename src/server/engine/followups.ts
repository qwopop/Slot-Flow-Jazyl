import { sql } from "../db";
import { reportError } from "../logger";
import { getProject } from "../projects";
import { hhmmToMinutes, inLocalRange, zonedParts, zonedToUtc } from "../time";
import { generateAndSend } from "./reply";

/** WhatsApp, Messenger and Instagram only allow free-form messages within 24 hours of the customer's last message; stay safely inside that. */
const WINDOW_MS = 23 * 3600 * 1000;
const WINDOWED_CHANNELS = new Set(["whatsapp", "messenger", "instagram"]);
/** Unsolicited reminders are spam on email and a ban risk on a personal WhatsApp number: these channels never get follow-ups. */
const NO_REMINDER_CHANNELS = new Set(["email", "whatsapp_qr"]);

export async function cancelFollowups(conversationId: string) {
  await sql`UPDATE followup_jobs SET status = 'cancelled' WHERE conversation_id = ${conversationId} AND status = 'scheduled'`;
}

/** Schedule rule step `step` relative to the customer's last message. */
export async function scheduleFollowups(projectId: string, conversationId: string, step = 0) {
  const p = await getProject(projectId);
  if (!p || !p.followups?.enabled) return;
  const delays = (p.followups.delays_minutes || []).filter((d) => d > 0);
  if (step >= delays.length) return;
  const [c] = await sql`SELECT last_customer_message_at, is_test, mode, booked, opted_out, channel FROM conversations WHERE id = ${conversationId}`;
  if (c && NO_REMINDER_CHANNELS.has(c.channel)) return;
  if (!c || c.is_test || c.mode !== "ai" || c.booked || c.opted_out || !c.last_customer_message_at) return;
  await cancelFollowups(conversationId);
  const base = new Date(c.last_customer_message_at).getTime();
  const runAt = new Date(Math.max(base + delays[step] * 60000, Date.now() + 5 * 60000));
  if (WINDOWED_CHANNELS.has(c.channel) && runAt.getTime() > base + WINDOW_MS) return;
  await sql`INSERT INTO followup_jobs (project_id, conversation_id, step, run_at) VALUES (${projectId}, ${conversationId}, ${step}, ${runAt})`;
}

export async function scheduleCustomFollowup(conversationId: string, projectId: string, delayMinutes: number, hint: string) {
  const [conv] = await sql`SELECT channel, last_customer_message_at FROM conversations WHERE id = ${conversationId}`;
  if (conv && NO_REMINDER_CHANNELS.has(conv.channel)) return;
  const runAt = new Date(Date.now() + delayMinutes * 60000);
  if (conv && WINDOWED_CHANNELS.has(conv.channel) && (!conv.last_customer_message_at || runAt.getTime() > new Date(conv.last_customer_message_at).getTime() + WINDOW_MS)) return;
  await cancelFollowups(conversationId);
  await sql`INSERT INTO followup_jobs (project_id, conversation_id, step, hint, run_at)
    VALUES (${projectId}, ${conversationId}, 0, ${hint || null}, ${runAt})`;
}

/** Next moment outside the quiet hours (e.g. 21:00-09:00 -> 09:00 + a few minutes). */
export function nextAllowedTime(now: Date, tz: string, quietStart: string, quietEnd: string): Date {
  if (!inLocalRange(now, tz, quietStart, quietEnd)) return now;
  const z = zonedParts(now, tz);
  const endMin = hhmmToMinutes(quietEnd);
  const cur = z.hour * 60 + z.minute;
  const dayOffset = cur >= endMin ? 1 : 0;
  const d = new Date(Date.UTC(z.year, z.month - 1, z.day + dayOffset));
  return zonedToUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), Math.floor(endMin / 60), endMin % 60, tz);
}

/** Send due follow-ups. Called by the worker every few seconds. */
export async function processDueFollowups(limit = 20, now = new Date()) {
  const due = await sql`
    UPDATE followup_jobs SET status = 'sent'
    WHERE id IN (SELECT id FROM followup_jobs WHERE status = 'scheduled' AND run_at <= ${now} ORDER BY run_at LIMIT ${limit} FOR UPDATE SKIP LOCKED)
    RETURNING *`;
  let sent = 0;
  for (const job of due) {
    try {
      const p = await getProject(job.project_id);
      const [c] = await sql`SELECT * FROM conversations WHERE id = ${job.conversation_id}`;
      if (!p || !c || c.mode !== "ai" || c.booked || c.opted_out || !p.followups?.enabled) {
        await sql`UPDATE followup_jobs SET status = 'skipped' WHERE id = ${job.id}`;
        continue;
      }
      // The customer wrote after this follow-up was planned: not silent anymore.
      if (c.last_customer_message_at && new Date(c.last_customer_message_at) > new Date(job.created_at)) {
        await sql`UPDATE followup_jobs SET status = 'skipped' WHERE id = ${job.id}`;
        continue;
      }
      if (WINDOWED_CHANNELS.has(c.channel) && (!c.last_customer_message_at || now.getTime() > new Date(c.last_customer_message_at).getTime() + WINDOW_MS)) {
        await sql`UPDATE followup_jobs SET status = 'skipped' WHERE id = ${job.id}`;
        continue;
      }
      const allowed = nextAllowedTime(now, p.timezone, p.followups.quiet_start || "21:00", p.followups.quiet_end || "09:00");
      if (allowed.getTime() > now.getTime()) {
        await sql`UPDATE followup_jobs SET status = 'scheduled', run_at = ${new Date(allowed.getTime() + Math.floor(Math.random() * 20) * 60000)} WHERE id = ${job.id}`;
        continue;
      }
      const r = await generateAndSend(job.conversation_id, { mode: "followup", hint: job.hint ?? undefined });
      if (r.status === "sent") {
        sent++;
        await scheduleFollowups(p.id, job.conversation_id, job.step + 1);
      } else {
        await sql`UPDATE followup_jobs SET status = 'skipped' WHERE id = ${job.id}`;
      }
    } catch (e) {
      await reportError(e, { where: "followup", jobId: job.id });
      await sql`UPDATE followup_jobs SET status = 'scheduled', run_at = now() + interval '10 minutes' WHERE id = ${job.id}`;
    }
  }
  return sent;
}
