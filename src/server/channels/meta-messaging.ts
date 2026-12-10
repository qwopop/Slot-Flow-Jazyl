import { z } from "zod";
import { decrypt, encrypt, hmacSha256, randomSecret, safeEqual } from "../crypto";
import { sql } from "../db";
import { env } from "../env";
import { ingest } from "../engine/pipeline";
import { HttpError } from "../http";
import { audit } from "../projects";
import { graph, metaFetch, WhatsappError } from "./whatsapp";
import { splitMessage } from "./telegram";
import type { ChannelAdapter, ChannelRow, InboundMessage } from "./types";

/**
 * Facebook Messenger and Instagram direct messages through the Meta Graph API.
 * Both use the same webhook format (object "page" / "instagram" with `messaging` events), the same signature
 * (X-Hub-Signature-256 with the app secret) and the same send call, so they share this module.
 * Free-form replies are only allowed within 24 hours of the customer's last message.
 */

export type MetaKind = "messenger" | "instagram";

interface KindConfig {
  object: string;
  /** Graph path that returns the account (also used to check the credentials). */
  accountPath: (id: string) => string;
  accountName: (d: { name?: string; username?: string }) => string | undefined;
  maxText: number;
}

const KINDS: Record<MetaKind, KindConfig> = {
  messenger: { object: "page", accountPath: (id) => `${id}?fields=name`, accountName: (d) => d.name, maxText: 1900 },
  instagram: { object: "instagram", accountPath: (id) => `${id}?fields=username,name`, accountName: (d) => (d.username ? `@${d.username}` : d.name), maxText: 900 },
};

export const connectSchema = z.object({
  /** Facebook Page ID (Messenger) or Instagram professional account ID (Instagram). */
  accountId: z.string().trim().regex(/^\d{5,25}$/),
  accessToken: z.string().trim().min(20).max(1000).regex(/^\S+$/),
  appSecret: z.string().trim().regex(/^[A-Za-z0-9]{16,64}$/),
});

interface Creds {
  token: string;
  appSecret: string;
}
const credsOf = (c: { credentials_enc: string | null }): Creds => JSON.parse(decrypt(c.credentials_enc!));
export const metaWebhookUrl = (channelId: string) => `${env.appUrl}/api/meta/${channelId}`;

// ---------- connection ----------

export async function connectMeta(kind: MetaKind, projectId: string, input: z.infer<typeof connectSchema>) {
  let acc: { name?: string; username?: string };
  try {
    acc = await graph(input.accessToken, KINDS[kind].accountPath(input.accountId));
  } catch (e) {
    throw new HttpError(400, "meta_rejected_credentials", (e as Error).message);
  }
  const [other] = await sql`SELECT project_id FROM channels WHERE type = ${kind} AND external_id = ${input.accountId} AND project_id <> ${projectId}`;
  if (other) throw new HttpError(409, "meta_already_connected_elsewhere");
  const creds = encrypt(JSON.stringify({ token: input.accessToken, appSecret: input.appSecret } satisfies Creds));
  const name = KINDS[kind].accountName(acc) || input.accountId;
  const verifyToken = randomSecret(18);
  const [existing] = await sql`SELECT id FROM channels WHERE project_id = ${projectId} AND type = ${kind}`;
  if (existing) {
    await sql`UPDATE channels SET credentials_enc = ${creds}, external_id = ${input.accountId}, external_name = ${name},
      webhook_secret = ${verifyToken}, status = 'active', last_error = NULL WHERE id = ${existing.id}`;
  } else {
    await sql`INSERT INTO channels (project_id, type, credentials_enc, external_id, external_name, webhook_secret)
      VALUES (${projectId}, ${kind}, ${creds}, ${input.accountId}, ${name}, ${verifyToken})`;
  }
  await audit(projectId, "owner", `channel.${kind}.connected`, { account: name });
  return metaInfo(kind, projectId);
}

export async function disconnectMeta(kind: MetaKind, projectId: string) {
  await sql`DELETE FROM channels WHERE project_id = ${projectId} AND type = ${kind}`;
  await audit(projectId, "owner", `channel.${kind}.disconnected`);
}

/** What the dashboard shows. Never includes the token or app secret. */
export async function metaInfo(kind: MetaKind, projectId: string) {
  const [c] = await sql`SELECT id, external_name, webhook_secret, status, last_error, last_event_at FROM channels WHERE project_id = ${projectId} AND type = ${kind}`;
  if (!c) return { enabled: false as const };
  return {
    enabled: true as const,
    name: c.external_name as string,
    status: c.status as string,
    last_error: c.last_error as string | null,
    last_event_at: c.last_event_at as string | null,
    webhook_url: metaWebhookUrl(c.id),
    verify_token: c.webhook_secret as string,
  };
}

export async function metaHealth(kind: MetaKind, projectId: string) {
  const [c] = await sql`SELECT * FROM channels WHERE project_id = ${projectId} AND type = ${kind}`;
  if (!c) throw new HttpError(404, "not_found");
  try {
    await graph(credsOf(c as never).token, KINDS[kind].accountPath(c.external_id));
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
export async function verifyMetaWebhook(channelId: string, mode: string | null, token: string | null, challenge: string | null) {
  if (!/^[0-9a-f-]{36}$/.test(channelId) || mode !== "subscribe" || !token || !challenge) return null;
  const [c] = await sql`SELECT webhook_secret FROM channels WHERE id = ${channelId} AND type IN ('messenger','instagram')`;
  if (!c?.webhook_secret || !safeEqual(token, c.webhook_secret)) return null;
  return challenge.slice(0, 200);
}

interface Attachment {
  type?: string;
  payload?: { url?: string; sticker_id?: number; coordinates?: { lat?: number; long?: number } };
}
interface MessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: { mid?: string; text?: string; is_echo?: boolean; attachments?: Attachment[]; quick_reply?: { payload?: string } };
  postback?: { mid?: string; title?: string; payload?: string };
}
interface MetaPayload {
  object?: string;
  entry?: { id?: string; messaging?: MessagingEvent[] }[];
}

const MEDIA_HOST_RE = /(^|\.)(fbcdn\.net|cdninstagram\.com|fbsbx\.com|facebook\.com|instagram\.com)$/i;

/** Turn a messaging event into the common inbound shape. Returns null for echoes, receipts and things the bot cannot handle. */
export function normalizeMetaEvent(kind: MetaKind, ev: MessagingEvent): Omit<InboundMessage, "projectId" | "channelId"> | null {
  const from = ev.sender?.id;
  if (!from || !/^\d{5,25}$/.test(from)) return null;
  const base = { channel: kind, customerExternalId: from, timestamp: ev.timestamp && ev.timestamp > 0 ? new Date(ev.timestamp) : new Date() };
  if (ev.postback) {
    const text = ev.postback.title || ev.postback.payload;
    return text ? { ...base, type: "text", content: text.slice(0, 500), externalMessageId: ev.postback.mid } : null;
  }
  const m = ev.message;
  if (!m || m.is_echo || !m.mid) return null;
  const common = { ...base, externalMessageId: m.mid };
  if (m.text) return { ...common, type: "text", content: m.text };
  const a = m.attachments?.[0];
  if (!a) return null;
  const url = a.payload?.url;
  switch (a.type) {
    case "image":
      if (a.payload?.sticker_id) return { ...common, type: "text", content: "👍" };
      return url ? { ...common, type: "image", content: "", mediaRef: url, mediaMime: "image/jpeg" } : null;
    case "audio":
      return url ? { ...common, type: "voice", content: "", mediaRef: url, mediaMime: "audio/mp4" } : null;
    case "file":
      return url ? { ...common, type: "file", content: "", mediaRef: url, mediaMime: "application/octet-stream", mediaName: decodeURIComponent(new URL(url).pathname.split("/").pop() || "file").slice(0, 120) } : null;
    case "location": {
      const c = a.payload?.coordinates;
      return c ? { ...common, type: "text", content: `📍 Location (${c.lat}, ${c.long})` } : null;
    }
    default:
      return null; // video, shares, story mentions, reels, fallbacks
  }
}

/** Best effort: the customer's name (and Instagram username) for a new conversation. Never blocks the message. */
async function profileOf(kind: MetaKind, token: string, id: string): Promise<{ name?: string; username?: string }> {
  try {
    const p = await graph<{ name?: string; username?: string }>(token, `${id}?fields=${kind === "instagram" ? "name,username" : "name"}`);
    return { name: p.name?.trim().slice(0, 120) || undefined, username: kind === "instagram" ? p.username?.slice(0, 60) : undefined };
  } catch {
    return {};
  }
}

/** Entry point for POST /api/meta/<channelId>. `raw` is the unparsed request body (the signature covers the exact bytes). */
export async function handleMetaWebhook(channelId: string, raw: string, signature: string | null) {
  if (!/^[0-9a-f-]{36}$/.test(channelId)) return { status: 404 as const };
  const [ch] = await sql`SELECT * FROM channels WHERE id = ${channelId} AND type IN ('messenger','instagram')`;
  if (!ch) return { status: 404 as const };
  const kind = ch.type as MetaKind;
  const creds = credsOf(ch as never);
  if (!signature || !safeEqual(signature, `sha256=${hmacSha256(creds.appSecret, raw)}`)) return { status: 401 as const };
  let payload: MetaPayload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return { status: 400 as const };
  }
  if (payload.object !== KINDS[kind].object) return { status: 200 as const, handled: 0 };
  let handled = 0;
  for (const entry of payload.entry ?? []) {
    if (entry.id !== ch.external_id) continue;
    for (const ev of entry.messaging ?? []) {
      if (ev.sender?.id === ch.external_id) continue; // our own messages
      const norm = normalizeMetaEvent(kind, ev);
      if (!norm) continue;
      const [known] = await sql`SELECT 1 FROM customers WHERE project_id = ${ch.project_id} AND channel = ${kind} AND external_id = ${norm.customerExternalId}`;
      const profile = known ? {} : await profileOf(kind, creds.token, norm.customerExternalId);
      const r = await ingest({ ...norm, customerName: profile.name, customerUsername: profile.username, projectId: ch.project_id, channelId: ch.id });
      if (r.status === "queued") handled++;
    }
  }
  await sql`UPDATE channels SET last_event_at = now(), status = CASE WHEN status = 'error' THEN 'active' ELSE status END, last_error = NULL WHERE id = ${ch.id}`;
  return { status: 200 as const, handled };
}

// ---------- adapters ----------

function makeAdapter(kind: MetaKind): ChannelAdapter {
  return {
    async sendText(ch: ChannelRow, to: string, text: string) {
      const { token } = credsOf(ch);
      let lastId: string | undefined;
      for (const part of splitMessage(text, KINDS[kind].maxText)) {
        try {
          const r = await graph<{ message_id?: string }>(token, `${ch.external_id}/messages`, {
            body: { recipient: { id: to }, ...(kind === "messenger" ? { messaging_type: "RESPONSE" } : {}), message: { text: part } },
          });
          lastId = r.message_id ?? lastId;
        } catch (e) {
          if (e instanceof WhatsappError && (e.code === 190 || e.code === 102)) {
            await sql`UPDATE channels SET status = 'error', last_error = ${"Access token expired or revoked: create a new token in Meta and reconnect."} WHERE id = ${ch.id}`;
          }
          throw e;
        }
      }
      return lastId;
    },
    async sendTyping(ch: ChannelRow, to: string) {
      try {
        await graph(credsOf(ch).token, `${ch.external_id}/messages`, { body: { recipient: { id: to }, sender_action: "typing_on" } });
      } catch {
        /* non-critical */
      }
    },
    async downloadMedia(_ch: ChannelRow, url: string) {
      let u: URL;
      try {
        u = new URL(url);
      } catch {
        throw new Error("bad_media_url");
      }
      const apiHost = new URL(env.metaApiBase).host;
      if ((u.protocol !== "https:" || !MEDIA_HOST_RE.test(u.hostname)) && u.host !== apiHost) throw new Error("media_url_not_allowed");
      // The attachment URLs are signed and public: the access token is deliberately not sent to the CDN.
      const res = await metaFetch(url, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`meta_media_${res.status}`);
      const len = Number(res.headers.get("content-length") || 0);
      if (len > 20 * 1024 * 1024) throw new Error("file_too_large");
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 20 * 1024 * 1024) throw new Error("file_too_large");
      const last = decodeURIComponent(u.pathname.split("/").pop() || "file");
      return { buf, filename: /\.[A-Za-z0-9]{2,5}$/.test(last) ? last.slice(-80) : `${last.slice(0, 40) || "file"}.mp4` };
    },
  };
}

export const messengerAdapter = makeAdapter("messenger");
export const instagramAdapter = makeAdapter("instagram");
