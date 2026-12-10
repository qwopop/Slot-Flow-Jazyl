import { resilientFetch } from "../resilience";
import { z } from "zod";
import { decrypt, encrypt, hmacSha256, randomSecret, safeEqual } from "../crypto";
import { sql } from "../db";
import { env } from "../env";
import { ingest } from "../engine/pipeline";
import { HttpError } from "../http";
import { audit } from "../projects";
import { splitMessage } from "./telegram";
import type { ChannelAdapter, ChannelRow, InboundMessage } from "./types";

/**
 * WhatsApp through the official WhatsApp Business Cloud API (Meta).
 * Inbound: Meta calls /api/whatsapp/<channelId> (signed with the app secret).
 * Outbound: POST <graph>/<phone number id>/messages. Free-form replies are only allowed within
 * 24 hours of the customer's last message (WhatsApp rule), so the bot never starts conversations or sends late reminders.
 */

export const connectSchema = z.object({
  phoneNumberId: z.string().trim().regex(/^\d{5,25}$/),
  accessToken: z.string().trim().min(20).max(1000).regex(/^\S+$/),
  appSecret: z.string().trim().regex(/^[A-Za-z0-9]{16,64}$/),
});

interface Creds {
  token: string;
  appSecret: string;
}

// ---------- Graph API (replaceable in tests) ----------

type GraphFetch = (url: string, init?: RequestInit) => Promise<Response>;
let graphFetch: GraphFetch = (url, init) => fetch(url, init);
/** Replace the HTTP client used for every Meta channel (WhatsApp, Messenger, Instagram); tests use it to fake the Graph API. */
export function setWhatsappFetch(f: GraphFetch | null) {
  graphFetch = f ?? ((url, init) => fetch(url, init));
}
export const metaFetch: GraphFetch = (url, init) => graphFetch(url, init);

export class WhatsappError extends Error {
  constructor(message: string, public code?: number, public subcode?: number) {
    super(message);
  }
}

/** Shared Graph API client for all Meta channels. */
export async function graph<T>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await resilientFetch(graphFetch, `${env.metaApiBase}/${path}`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: { authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  }, { timeoutMs: 20000 }); // a send is a POST: only repeated when Meta says it did not process it (429/503)
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number; error_subcode?: number } } & T;
  if (!res.ok) {
    const code = data.error?.code;
    const sub = data.error?.error_subcode;
    // 131047 (WhatsApp), subcodes 2018278 (Messenger) and 2534022 (Instagram) = outside the 24 hour window; 190 / 102 = token expired or revoked.
    const late = code === 131047 || sub === 2018278 || sub === 2534022;
    const msg = late ? "window_closed: the customer wrote more than 24 hours ago, replies are only allowed within 24 hours" : data.error?.message || `meta_${res.status}`;
    throw new WhatsappError(msg, code, sub);
  }
  return data;
}

// ---------- connection ----------

const credsOf = (c: { credentials_enc: string | null }): Creds => JSON.parse(decrypt(c.credentials_enc!));
export const webhookUrl = (channelId: string) => `${env.appUrl}/api/whatsapp/${channelId}`;

export async function connectWhatsapp(projectId: string, input: z.infer<typeof connectSchema>) {
  let phone: { display_phone_number?: string; verified_name?: string };
  try {
    phone = await graph(input.accessToken, `${input.phoneNumberId}?fields=display_phone_number,verified_name`);
  } catch (e) {
    throw new HttpError(400, "whatsapp_rejected_credentials", (e as Error).message);
  }
  const [other] = await sql`SELECT project_id FROM channels WHERE type = 'whatsapp' AND external_id = ${input.phoneNumberId} AND project_id <> ${projectId}`;
  if (other) throw new HttpError(409, "whatsapp_already_connected_elsewhere");
  const creds = encrypt(JSON.stringify({ token: input.accessToken, appSecret: input.appSecret } satisfies Creds));
  const name = phone.display_phone_number || phone.verified_name || input.phoneNumberId;
  const verifyToken = randomSecret(18);
  const [existing] = await sql`SELECT id FROM channels WHERE project_id = ${projectId} AND type = 'whatsapp'`;
  if (existing) {
    await sql`UPDATE channels SET credentials_enc = ${creds}, external_id = ${input.phoneNumberId}, external_name = ${name},
      webhook_secret = ${verifyToken}, status = 'active', last_error = NULL WHERE id = ${existing.id}`;
  } else {
    await sql`INSERT INTO channels (project_id, type, credentials_enc, external_id, external_name, webhook_secret)
      VALUES (${projectId}, 'whatsapp', ${creds}, ${input.phoneNumberId}, ${name}, ${verifyToken})`;
  }
  await audit(projectId, "owner", "channel.whatsapp.connected", { number: name });
  return whatsappInfo(projectId);
}

export async function disconnectWhatsapp(projectId: string) {
  await sql`DELETE FROM channels WHERE project_id = ${projectId} AND type = 'whatsapp'`;
  await audit(projectId, "owner", "channel.whatsapp.disconnected");
}

/** What the dashboard shows. Never includes the token or app secret. */
export async function whatsappInfo(projectId: string) {
  const [c] = await sql`SELECT id, external_name, webhook_secret, status, last_error, last_event_at FROM channels WHERE project_id = ${projectId} AND type = 'whatsapp'`;
  if (!c) return { enabled: false as const };
  return {
    enabled: true as const,
    number: c.external_name as string,
    status: c.status as string,
    last_error: c.last_error as string | null,
    last_event_at: c.last_event_at as string | null,
    webhook_url: webhookUrl(c.id),
    verify_token: c.webhook_secret as string,
  };
}

export async function whatsappHealth(projectId: string) {
  const [c] = await sql`SELECT * FROM channels WHERE project_id = ${projectId} AND type = 'whatsapp'`;
  if (!c) throw new HttpError(404, "not_found");
  try {
    await graph(credsOf(c as never).token, `${c.external_id}?fields=display_phone_number`);
    await sql`UPDATE channels SET status = 'active', last_error = NULL WHERE id = ${c.id}`;
    return { ok: true, lastError: null as string | null, last_event_at: c.last_event_at as string | null };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await sql`UPDATE channels SET status = 'error', last_error = ${msg} WHERE id = ${c.id}`;
    return { ok: false, lastError: msg, last_event_at: c.last_event_at as string | null };
  }
}

// ---------- webhook ----------

/** GET handshake: Meta sends hub.mode=subscribe, hub.verify_token and hub.challenge. Returns the challenge to echo back, or null. */
export async function verifyWebhook(channelId: string, mode: string | null, token: string | null, challenge: string | null) {
  if (!/^[0-9a-f-]{36}$/.test(channelId) || mode !== "subscribe" || !token || !challenge) return null;
  const [c] = await sql`SELECT webhook_secret FROM channels WHERE id = ${channelId} AND type = 'whatsapp'`;
  if (!c?.webhook_secret || !safeEqual(token, c.webhook_secret)) return null;
  return challenge.slice(0, 200);
}

interface WaMessage {
  id: string;
  from: string;
  timestamp?: string;
  type: string;
  text?: { body?: string };
  image?: { id: string; mime_type?: string; caption?: string };
  audio?: { id: string; mime_type?: string };
  document?: { id: string; mime_type?: string; filename?: string; caption?: string };
  sticker?: unknown;
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
}
interface WaPayload {
  entry?: {
    changes?: {
      field?: string;
      value?: { metadata?: { phone_number_id?: string }; contacts?: { wa_id?: string; profile?: { name?: string } }[]; messages?: WaMessage[] };
    }[];
  }[];
}

/** Turn a WhatsApp message into the common inbound shape. Returns null for things the bot cannot handle (reactions, statuses, unsupported types). */
export function normalizeWhatsappMessage(m: WaMessage, profileName?: string): Omit<InboundMessage, "projectId" | "channelId"> | null {
  if (!m.id || !m.from || !/^\d{5,20}$/.test(m.from)) return null;
  const ts = Number(m.timestamp);
  const base = {
    channel: "whatsapp" as const,
    customerExternalId: m.from,
    customerName: profileName?.trim().slice(0, 120) || undefined,
    phone: `+${m.from}`,
    externalMessageId: m.id,
    timestamp: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : new Date(),
  };
  switch (m.type) {
    case "text":
      return m.text?.body ? { ...base, type: "text", content: m.text.body } : null;
    case "button":
      return m.button?.text ? { ...base, type: "text", content: m.button.text } : null;
    case "interactive": {
      const t = m.interactive?.button_reply?.title || m.interactive?.list_reply?.title;
      return t ? { ...base, type: "text", content: t } : null;
    }
    case "audio":
      return m.audio?.id ? { ...base, type: "voice", content: "", mediaRef: m.audio.id, mediaMime: m.audio.mime_type || "audio/ogg" } : null;
    case "image":
      return m.image?.id ? { ...base, type: "image", content: m.image.caption ?? "", mediaRef: m.image.id, mediaMime: m.image.mime_type || "image/jpeg" } : null;
    case "document":
      return m.document?.id
        ? { ...base, type: "file", content: m.document.caption ?? "", mediaRef: m.document.id, mediaMime: m.document.mime_type || "application/octet-stream", mediaName: m.document.filename }
        : null;
    case "sticker":
      return { ...base, type: "text", content: "👍" };
    case "location": {
      const l = m.location;
      if (!l) return null;
      return { ...base, type: "text", content: `📍 ${[l.name, l.address].filter(Boolean).join(", ") || "Location"} (${l.latitude}, ${l.longitude})` };
    }
    default:
      return null;
  }
}

/** Entry point for POST /api/whatsapp/<channelId>. `raw` is the unparsed request body (the signature covers the exact bytes). */
export async function handleWhatsappWebhook(channelId: string, raw: string, signature: string | null) {
  if (!/^[0-9a-f-]{36}$/.test(channelId)) return { status: 404 as const };
  const [ch] = await sql`SELECT * FROM channels WHERE id = ${channelId} AND type = 'whatsapp'`;
  if (!ch) return { status: 404 as const };
  const { appSecret } = credsOf(ch as never);
  const expected = `sha256=${hmacSha256(appSecret, raw)}`;
  if (!signature || !safeEqual(signature, expected)) return { status: 401 as const };
  let payload: WaPayload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return { status: 400 as const };
  }
  let handled = 0;
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (!v?.messages?.length) continue; // delivery / read statuses
      if (v.metadata?.phone_number_id && v.metadata.phone_number_id !== ch.external_id) continue;
      for (const m of v.messages) {
        const name = v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
        const norm = normalizeWhatsappMessage(m, name);
        if (!norm) continue;
        const r = await ingest({ ...norm, projectId: ch.project_id, channelId: ch.id });
        if (r.status === "queued") handled++;
      }
    }
  }
  await sql`UPDATE channels SET last_event_at = now(), status = CASE WHEN status = 'error' THEN 'active' ELSE status END, last_error = NULL WHERE id = ${ch.id}`;
  return { status: 200 as const, handled };
}

// ---------- adapter ----------

const MEDIA_HOST_RE = /(^|\.)(facebook\.com|fbcdn\.net|fbsbx\.com|whatsapp\.net|whatsapp\.com)$/i;

export const whatsappAdapter: ChannelAdapter = {
  async sendText(ch: ChannelRow, to: string, text: string) {
    const { token } = credsOf(ch);
    let lastId: string | undefined;
    for (const part of splitMessage(text)) {
      try {
        const r = await graph<{ messages?: { id: string }[] }>(token, `${ch.external_id}/messages`, {
          body: { messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { preview_url: false, body: part } },
        });
        lastId = r.messages?.[0]?.id ?? lastId;
      } catch (e) {
        if (e instanceof WhatsappError && (e.code === 190 || e.code === 102)) {
          await sql`UPDATE channels SET status = 'error', last_error = ${"Access token expired or revoked: create a new token in Meta and reconnect."} WHERE id = ${ch.id}`;
        }
        throw e;
      }
    }
    return lastId;
  },
  async sendTyping() {
    // The Cloud API can only show "typing" for a specific incoming message id; not worth the extra call.
  },
  async downloadMedia(ch: ChannelRow, mediaId: string) {
    const { token } = credsOf(ch);
    if (!/^[A-Za-z0-9_-]{5,64}$/.test(mediaId)) throw new Error("bad_media_id");
    const meta = await graph<{ url: string; mime_type?: string; file_size?: number }>(token, mediaId);
    if (meta.file_size && meta.file_size > 20 * 1024 * 1024) throw new Error("file_too_large");
    const u = new URL(meta.url);
    if (u.protocol !== "https:" && u.host !== new URL(env.metaApiBase).host) throw new Error("media_url_not_allowed");
    if (!MEDIA_HOST_RE.test(u.hostname) && u.host !== new URL(env.metaApiBase).host) throw new Error("media_url_not_allowed");
    const res = await graphFetch(meta.url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`whatsapp_media_${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 20 * 1024 * 1024) throw new Error("file_too_large");
    const ext = (meta.mime_type || "").includes("ogg") ? "ogg" : (meta.mime_type || "").split("/")[1]?.split(";")[0] || "bin";
    return { buf, filename: `${mediaId}.${ext}` };
  },
};
