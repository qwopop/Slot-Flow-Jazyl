import { sql } from "@/server/db";
import { setAdapterOverride } from "@/server/channels";
import type { ChannelAdapter } from "@/server/channels/types";
import { encrypt } from "@/server/crypto";
import { createProject } from "@/server/projects";
import { tick } from "@/worker/run";

export async function resetDb() {
  await sql`TRUNCATE projects, jobs, rate_limits, heartbeats, audit_log, funnel_events, pilot_requests, oauth_clients RESTART IDENTITY CASCADE`;
}

interface Sent {
  chatId: string;
  text: string;
}

/** Fake Telegram adapter that records outgoing messages instead of calling the API. */
export function captureTelegram() {
  const sent: Sent[] = [];
  const adapter: ChannelAdapter = {
    async sendText(_ch, chatId, text) {
      sent.push({ chatId, text });
      return String(1000 + sent.length);
    },
    async sendTyping() {},
    async downloadMedia() {
      return { buf: Buffer.from("fake"), filename: "voice.ogg" };
    },
  };
  setAdapterOverride("telegram", adapter);
  return sent;
}

export async function makeProject(opts: { prices?: [string, string][]; booking?: boolean; prompt?: string } = {}) {
  const { project, token } = await createProject({
    name: "Smile Dental",
    description: "Dental clinic in Almaty",
    uiLanguage: "ru",
    model: "gpt-4.1-mini",
    prompt: opts.prompt ?? "You are the assistant of Smile Dental.",
    workingHours: { mon: [["09:00", "18:00"]], tue: [["09:00", "18:00"]], wed: [["09:00", "18:00"]], thu: [["09:00", "18:00"]], fri: [["09:00", "18:00"]], sat: [["10:00", "14:00"]], sun: [] },
  });
  for (const [i, [name, price]] of (opts.prices ?? []).entries()) {
    await sql`INSERT INTO price_items (project_id, name, price, sort) VALUES (${project.id}, ${name}, ${price}, ${i})`;
  }
  if (opts.booking) await sql`UPDATE projects SET booking = '{"enabled":true,"slot_minutes":60,"days_ahead":14}'::jsonb WHERE id = ${project.id}`;
  const [channel] = await sql`INSERT INTO channels (project_id, type, credentials_enc, external_name, external_id, webhook_secret)
    VALUES (${project.id}, 'telegram', ${encrypt("123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij")}, 'smile_bot', ${"bot" + project.id.slice(0, 8)}, 'whsecret') RETURNING *`;
  return { project, token, channel };
}

let msgId = 1;
export function tgUpdate(chatId: number, text: string, extra: Record<string, unknown> = {}) {
  const id = msgId++;
  return {
    update_id: id,
    message: { message_id: id, date: Math.floor(Date.now() / 1000), chat: { id: chatId, type: "private" }, from: { id: chatId, first_name: "Aigerim" }, text, ...extra },
  };
}

/** Run worker ticks until the queue is idle. */
export async function drain(max = 10) {
  for (let i = 0; i < max; i++) {
    const n = await tick();
    if (n === 0) return;
  }
}
