import { z } from "zod";
import { decrypt, encrypt, hmacSha256, safeEqual } from "../crypto";
import { sql } from "../db";
import { env } from "../env";
import { ingest } from "../engine/pipeline";
import { HttpError } from "../http";
import { audit } from "../projects";
import { resilientFetch } from "../resilience";
import { safeFetch } from "../safe-fetch";
import { splitMessage } from "./telegram";
import type { ChannelAdapter, ChannelRow, InboundMessage } from "./types";

/**
 * Viber through a Viber Bot (https://developers.viber.com/docs/api/rest-bot-api/). The owner creates a bot in the
 * Viber admin panel and pastes its token. Every webhook call is signed: X-Viber-Content-Signature is the HMAC-SHA256
 * of the exact request body with the bot token. Replies go out with POST /pa/send_message. The bot answers people
 * who wrote to it; it never starts chats.
 */

const API = "https://chatapi.viber.com/pa";
const MAX_TEXT = 7000;
const MAX_MEDIA = 20 * 1024 * 1024;

type ViberFetch = (url: string, init?: RequestInit) => Promise<Response>;
let viberFetch: ViberFetch = (url, init) => fetch(url, init);
/** Tests replace the HTTP client to talk to a fake Viber API. */
export function setViberFetch(f: ViberFetch | null) {
  viberFetch = f ?? ((url, init) => fetch(url, init));
}

class ViberError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const connectSchema = z.object({
  /** The bot's authentication token from the Viber admin panel. */
  token: z.string().trim().regex(/^[A-Za-z0-9-]{20,100}$/),
});

/** One call to the Viber REST API. Viber answers HTTP 200 with `status` 0 on success and a non-zero code otherwise. */
async function call<T extends object = Record<string, unknown>>(token: string, path: string, body: Record<string, unknown>, idempotent = true): Promise<T & { status: number }> {
  const res = await resilientFetch(viberFetch, `${API}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-viber-auth-token": token },
    body: JSON.stringify(body),
  }, { timeoutMs: 20_000, idempotent });
  let data: { status?: number; status_message?: string };
  try {
    data = await res.json();
  } catch {
    throw new ViberError(-1, `viber_http_${res.status}`);
  }
  if (typeof data.status !== "number") throw new ViberError(-1, `viber_http_${res.status}`);
  if (data.status !== 0) throw new ViberError(data.status, data.status_message ?? "viber_error");
  return data as T & { status: number };
}

const tokenOf = (c: { credentials_enc: string | null }) => decrypt(c.credentials_enc!);
const webhookUrl = (channelId: string) => `${env.appUrl}/api/viber/${channelId}`;

// ---------- connection ----------

export async function connectViber(projectId: string, token: string) {
  let account: { id?: string; name?: string };
  try {
    account = await call(token, "get_account_info", {});
  } catch (e) {
    // Only a real answer from Viber (non-zero status) means the token is wrong; anything else is a network or gateway problem.
    if (e instanceof ViberError && e.status > 0) throw new HttpError(400, "viber_rejected_token", e.message);
    throw new HttpError(502, "viber_unreachable", e instanceof Error ? e.message : undefined);
  }
  if (!account.id) throw new HttpError(400, "viber_rejected_token");
  const [other] = await sql`SELECT project_id FROM channels WHERE type = 'viber' AND external_id = ${account.id} AND project_id <> ${projectId}`;
  if (other) throw new HttpError(409, "viber_already_connected_elsewhere");
  const name = (account.name ?? account.id).slice(0, 28);
  const [existing] = await sql`SELECT id, credentials_enc, external_id, external_name, status, last_error FROM channels WHERE project_id = ${projectId} AND type = 'viber'`;
  let channelId: string;
  if (existing) {
    channelId = existing.id;
    await sql`UPDATE channels SET credentials_enc = ${encrypt(token)}, external_id = ${account.id}, external_name = ${name}, status = 'active', last_error = NULL WHERE id = ${channelId}`;
  } else {
    const [row] = await sql`INSERT INTO channels (project_id, type, credentials_enc, external_id, external_name)
      VALUES (${projectId}, 'viber', ${encrypt(token)}, ${account.id}, ${name}) RETURNING id`;
    channelId = row.id;
  }
  try {
    // Viber calls the address once, right away, with an event signed by the NEW token: the new token must already be
    // stored for the route to accept it. If registration fails, the previous connection is put back as it was.
    await call(token, "set_webhook", { url: webhookUrl(channelId), event_types: ["message"] });
  } catch (e) {
    if (existing) {
      await sql`UPDATE channels SET credentials_enc = ${existing.credentials_enc}, external_id = ${existing.external_id}, external_name = ${existing.external_name},
        status = ${existing.status}, last_error = ${existing.last_error} WHERE id = ${channelId}`;
    } else {
      await sql`DELETE FROM channels WHERE id = ${channelId}`;
    }
    throw new HttpError(400, "viber_webhook_failed", e instanceof ViberError ? e.message : undefined);
  }
  await audit(projectId, "owner", "channel.viber.connected", { account: name });
  return viberInfo(projectId);
}

export async function disconnectViber(projectId: string) {
  const [c] = await sql`SELECT credentials_enc FROM channels WHERE project_id = ${projectId} AND type = 'viber'`;
  if (c) {
    try {
      await call(tokenOf(c as never), "set_webhook", { url: "" }); // Viber: an empty address removes the webhook
    } catch {
      /* the channel is removed anyway; a stale webhook is rejected by the missing channel */
    }
  }
  await sql`DELETE FROM channels WHERE project_id = ${projectId} AND type = 'viber'`;
  await audit(projectId, "owner", "channel.viber.disconnected");
}

/** What the dashboard shows. Never includes the token. */
export async function viberInfo(projectId: string) {
  const [c] = await sql`SELECT external_name, status, last_error, last_event_at FROM channels WHERE project_id = ${projectId} AND type = 'viber'`;
  if (!c) return { enabled: false as const };
  return { enabled: true as const, name: c.external_name as string, status: c.status as string, last_error: c.last_error as string | null, last_event_at: c.last_event_at as string | null };
}

export async function viberHealth(projectId: string) {
  const [c] = await sql`SELECT * FROM channels WHERE project_id = ${projectId} AND type = 'viber'`;
  if (!c) throw new HttpError(404, "not_found");
  try {
    await call(tokenOf(c as never), "get_account_info", {});
    await sql`UPDATE channels SET status = 'active', last_error = NULL WHERE id = ${c.id}`;
    return { ok: true, lastError: null as string | null, last_event_at: c.last_event_at as string | null };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await sql`UPDATE channels SET status = 'error', last_error = ${msg} WHERE id = ${c.id}`;
    return { ok: false, lastError: msg, last_event_at: c.last_event_at as string | null };
  }
}

// ---------- webhook ----------

interface ViberEvent {
  event?: string;
  timestamp?: number;
  message_token?: number | string;
  sender?: { id?: string; name?: string };
  message?: { type?: string; text?: string; media?: string; file_name?: string; location?: { lat?: number; lon?: number } };
}

type Normalized = Omit<InboundMessage, "projectId" | "channelId">;
type Common = Pick<Normalized, "channel" | "customerExternalId" | "customerName" | "externalMessageId" | "timestamp">;
type ViberMessage = NonNullable<ViberEvent["message"]>;

/** One converter per Viber message type; types that are not listed (stickers, video, contacts, URLs) are ignored. */
const CONVERTERS: Record<string, (m: ViberMessage, c: Common) => Normalized | null> = {
  text: (m, c) => (m.text ? { ...c, type: "text", content: m.text } : null),
  picture: (m, c) => (m.media ? { ...c, type: "image", content: m.text ?? "", mediaRef: m.media, mediaMime: "image/jpeg" } : null),
  file: (m, c) => (m.media ? { ...c, type: "file", content: "", mediaRef: m.media, mediaMime: "application/octet-stream", mediaName: (m.file_name || "file").slice(0, 120) } : null),
  location: (m, c) => (m.location ? { ...c, type: "text", content: `📍 Location (${m.location.lat}, ${m.location.lon})` } : null),
};

/** Turn a "message" event into the common inbound shape. Returns null for things the bot cannot handle. */
export function normalizeViberEvent(ev: ViberEvent): Normalized | null {
  const from = ev.sender?.id;
  const m = ev.message;
  if (ev.event !== "message" || !from || !m || ev.message_token == null) return null;
  const common: Common = {
    channel: "viber",
    customerExternalId: from,
    customerName: ev.sender?.name?.trim().slice(0, 120) || undefined,
    externalMessageId: String(ev.message_token),
    timestamp: ev.timestamp && ev.timestamp > 0 ? new Date(ev.timestamp) : new Date(),
  };
  const type = m.type ?? "";
  return Object.hasOwn(CONVERTERS, type) ? CONVERTERS[type](m, common) : null;
}

/** Entry point for POST /api/viber/<channelId>. `raw` is the unparsed request body (the signature covers the exact bytes). */
export async function handleViberWebhook(channelId: string, raw: string, signature: string | null) {
  if (!/^[0-9a-f-]{36}$/.test(channelId)) return { status: 404 as const };
  const [ch] = await sql`SELECT * FROM channels WHERE id = ${channelId} AND type = 'viber'`;
  if (!ch) return { status: 404 as const };
  if (!signature || !safeEqual(signature, hmacSha256(tokenOf(ch as never), raw))) return { status: 401 as const };
  let ev: ViberEvent;
  try {
    // message_token is a 64-bit integer: read as a JavaScript number it loses digits and two messages collide. Keep it as text.
    ev = JSON.parse(raw.replace(/("message_token"\s*:\s*)(\d+)/, '$1"$2"'));
  } catch {
    return { status: 400 as const };
  }
  const norm = normalizeViberEvent(ev);
  let handled = 0;
  if (norm) {
    const r = await ingest({ ...norm, projectId: ch.project_id, channelId: ch.id });
    if (r.status === "queued") handled++;
  }
  await sql`UPDATE channels SET last_event_at = now(), status = CASE WHEN status = 'error' THEN 'active' ELSE status END, last_error = NULL WHERE id = ${ch.id}`;
  return { status: 200 as const, handled };
}

// ---------- adapter ----------

export const viberAdapter: ChannelAdapter = {
  async sendText(ch: ChannelRow, to: string, text: string) {
    let last: string | undefined;
    for (const part of splitMessage(text, MAX_TEXT)) {
      try {
        const r = await call<{ message_token?: number | string }>(tokenOf(ch), "send_message", { receiver: to, min_api_version: 1, sender: { name: (ch.external_name ?? "SlotFlow").slice(0, 28) }, type: "text", text: part }, false);
        last = r.message_token != null ? String(r.message_token) : last;
      } catch (e) {
        if (e instanceof ViberError && e.status === 2) {
          // 2 = invalid authentication token: the owner regenerated or revoked it
          await sql`UPDATE channels SET status = 'error', last_error = ${"Viber token rejected: create a new token in Viber and reconnect."} WHERE id = ${ch.id}`;
        }
        throw e;
      }
    }
    return last;
  },
  async sendTyping() {
    /* the Viber Bot API has no typing indicator */
  },
  async downloadMedia(_ch: ChannelRow, url: string) {
    // The address comes from a signed webhook, but is still checked as an owner-supplied URL: public hosts only.
    const res = await safeFetch(url, {}, { maxBytes: MAX_MEDIA, timeoutMs: 30_000 });
    if (res.status !== 200) throw new Error(`viber_media_${res.status}`);
    const last = decodeURIComponent(new URL(url).pathname.split("/").pop() || "file");
    return { buf: res.body, filename: /\.[A-Za-z0-9]{2,5}$/.test(last) ? last.slice(-80) : `${last.slice(0, 40) || "file"}.jpg` };
  },
};
