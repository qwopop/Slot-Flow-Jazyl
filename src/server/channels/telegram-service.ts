import { decrypt, encrypt, randomSecret, safeEqual } from "../crypto";
import { sql } from "../db";
import { env } from "../env";
import { HttpError } from "../http";
import { ingest } from "../engine/pipeline";
import { audit } from "../projects";
import * as telegram from "./telegram";

/** Connect (or reconnect) a Telegram bot token to a project and register the webhook. */
export async function connectTelegram(projectId: string, rawToken: string) {
  const token = rawToken.trim();
  if (!telegram.isValidBotToken(token)) throw new HttpError(400, "invalid_bot_token");
  let me;
  try {
    me = await telegram.getMe(token);
  } catch {
    throw new HttpError(400, "telegram_rejected_token");
  }
  const [other] = await sql`SELECT project_id FROM channels WHERE type = 'telegram' AND external_id = ${String(me.id)} AND project_id <> ${projectId}`;
  if (other) throw new HttpError(409, "bot_already_connected_elsewhere");
  const secret = randomSecret(24);
  const existing = await sql`SELECT id FROM channels WHERE project_id = ${projectId} AND type = 'telegram'`;
  let channelId: string;
  if (existing.length) {
    channelId = existing[0].id;
    await sql`UPDATE channels SET credentials_enc = ${encrypt(token)}, external_id = ${String(me.id)}, external_name = ${me.username},
      webhook_secret = ${secret}, status = 'active', last_error = NULL WHERE id = ${channelId}`;
  } else {
    const [c] = await sql`INSERT INTO channels (project_id, type, credentials_enc, external_id, external_name, webhook_secret)
      VALUES (${projectId}, 'telegram', ${encrypt(token)}, ${String(me.id)}, ${me.username}, ${secret}) RETURNING id`;
    channelId = c.id;
  }
  const url = `${env.appUrl}/api/telegram/${channelId}`;
  try {
    // Polling mode (local development): no webhook, the worker fetches updates. A leftover webhook would block getUpdates.
    if (env.telegramMode === "polling") await telegram.deleteWebhook(token);
    else await telegram.setWebhook(token, url, secret);
  } catch (e) {
    await sql`UPDATE channels SET status = 'error', last_error = ${(e as Error).message.slice(0, 300)} WHERE id = ${channelId}`;
    throw new HttpError(502, "webhook_registration_failed", (e as Error).message);
  }
  await audit(projectId, "owner", "channel.telegram.connected", { bot: me.username });
  return { channelId, username: me.username };
}

export async function disconnectTelegram(projectId: string) {
  const [c] = await sql`SELECT * FROM channels WHERE project_id = ${projectId} AND type = 'telegram'`;
  if (!c) return;
  try {
    await telegram.deleteWebhook(decrypt(c.credentials_enc));
  } catch {
    /* token may be revoked already */
  }
  await sql`DELETE FROM channels WHERE id = ${c.id}`;
  await audit(projectId, "owner", "channel.telegram.disconnected");
}

/** Health check: ask Telegram for the webhook status. */
export async function telegramHealth(channel: { credentials_enc: string; last_error?: string | null }) {
  if (env.telegramMode === "polling") {
    try {
      const info = await telegram.tg<{ url: string; pending_update_count: number }>(decrypt(channel.credentials_enc), "getWebhookInfo");
      return { ok: !info.url && !channel.last_error, pending: info.pending_update_count, lastError: channel.last_error ?? (info.url ? "webhook_still_set" : null) };
    } catch (e) {
      return { ok: false, pending: 0, lastError: (e as Error).message };
    }
  }
  try {
    const info = await telegram.tg<{ url: string; pending_update_count: number; last_error_message?: string; last_error_date?: number }>(decrypt(channel.credentials_enc), "getWebhookInfo");
    return { ok: !!info.url && !info.last_error_message, pending: info.pending_update_count, lastError: info.last_error_message ?? null };
  } catch (e) {
    return { ok: false, pending: 0, lastError: (e as Error).message };
  }
}

/** Webhook entry point for a project's Telegram bot. Idempotent (Telegram retries are deduplicated). */
export async function handleTelegramWebhook(channelId: string, secretHeader: string | null, update: telegram.TgUpdate) {
  if (!/^[0-9a-f-]{36}$/.test(channelId)) return { status: 404 as const };
  const [ch] = await sql`SELECT * FROM channels WHERE id = ${channelId} AND type = 'telegram'`;
  if (!ch || !ch.webhook_secret || !secretHeader || !safeEqual(secretHeader, ch.webhook_secret)) return { status: 401 as const };
  return { status: 200 as const, result: await processTelegramUpdate(ch as never, update) };
}

async function processTelegramUpdate(ch: { id: string; project_id: string }, update: telegram.TgUpdate) {
  await sql`UPDATE channels SET last_event_at = now() WHERE id = ${ch.id}`;
  const norm = telegram.normalizeTelegramUpdate(update);
  if (!norm) return "ignored";
  const r = await ingest({ ...norm, projectId: ch.project_id, channelId: ch.id });
  return r.status;
}

const pollOffsets = new Map<string, number>();

/** Polling mode: fetch new messages for every active Telegram bot and feed them through the same pipeline as the webhook. Returns how many updates were handled. */
export async function pollTelegramOnce(): Promise<number> {
  const channels = await sql`SELECT * FROM channels WHERE type = 'telegram' AND status = 'active'`;
  let handled = 0;
  for (const ch of channels) {
    try {
      const updates = await telegram.getUpdates(decrypt(ch.credentials_enc), pollOffsets.get(ch.id));
      for (const u of updates) {
        pollOffsets.set(ch.id, u.update_id + 1);
        await processTelegramUpdate(ch as never, u);
        handled++;
      }
      if (ch.last_error) await sql`UPDATE channels SET last_error = NULL WHERE id = ${ch.id}`;
    } catch (e) {
      // 409 = a webhook is set for this bot; 401 = the token was revoked. Show it in the dashboard instead of failing the worker.
      await sql`UPDATE channels SET last_error = ${(e as Error).message.slice(0, 300)} WHERE id = ${ch.id}`;
    }
  }
  return handled;
}
