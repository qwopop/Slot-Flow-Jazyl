import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { sql } from "../db";
import { env } from "../env";
import { cancelFollowups } from "../engine/followups";
import { ingest } from "../engine/pipeline";
import { HttpError } from "../http";
import { log, reportError } from "../logger";
import { enqueue } from "../queue";
import { rateLimit } from "../ratelimit";
import { audit } from "../projects";
import { splitMessage } from "./telegram";
import type { ChannelAdapter, ChannelRow, InboundMessage } from "./types";
import { clearAuthState, loadDbAuthState } from "./wa-auth-state";
import { loadBaileys } from "./wa-baileys";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * WhatsApp for a PERSONAL number: the owner links SlotFlow as a "linked device" by scanning a QR code
 * (like WhatsApp Web). This uses an unofficial library and is against WhatsApp's terms: the number can be restricted.
 * Safety rules built in: the bot only answers people who wrote first, never starts chats, never sends reminders,
 * ignores groups / broadcasts / statuses, answers with human-like delays, caps its hourly volume and steps back
 * as soon as the owner types in a chat from the phone.
 *
 * The socket lives in the worker process (see syncWhatsappQrSessions); the web process only reads and writes the channel row.
 */

// ---------- types ----------

export interface WaSocket {
  ev: { on(event: string, handler: (arg: any) => void): void };
  user?: { id?: string; name?: string };
  sendMessage(jid: string, content: Record<string, unknown>): Promise<{ key?: { id?: string | null } } | undefined>;
  sendPresenceUpdate(type: string, jid?: string): Promise<void>;
  logout(): Promise<void>;
  end(error?: Error): void;
}
type Auth = { state: unknown; saveCreds: () => Promise<void> };
type SocketFactory = (auth: Auth, channelId: string) => Promise<WaSocket>;

type State = "pairing" | "connecting" | "linked" | "logged_out" | "qr_expired" | "error";

let socketFactory: SocketFactory | null = null;
/** Tests replace the real WhatsApp connection with a fake socket. */
export function setWhatsappQrSocketFactory(f: SocketFactory | null) {
  socketFactory = f;
}

const quietLogger = (() => {
  const noop = () => {};
  const l: any = { level: "silent", child: () => l, trace: noop, debug: noop, info: noop, warn: noop, error: (o: unknown) => log.debug("baileys", { o: String((o as any)?.err?.message ?? o).slice(0, 200) }), fatal: noop };
  return l;
})();

async function realSocket(auth: Auth): Promise<WaSocket> {
  const b = await loadBaileys();
  let version: [number, number, number] | undefined;
  try {
    version = (await b.fetchLatestBaileysVersion()).version; // an outdated built-in version makes WhatsApp refuse the connection
  } catch {
    /* use the library's default */
  }
  return b.makeWASocket({
    version,
    auth: auth.state,
    logger: quietLogger,
    browser: b.Browsers.macOS("Desktop"),
    printQRInTerminal: false,
    markOnlineOnConnect: false, // keep push notifications on the owner's phone
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
    getMessage: async () => undefined,
  });
}

// ---------- channel row helpers ----------

async function patchChannel(channelId: string, state: State, opts: { error?: string | null; patch?: Record<string, unknown>; number?: string } = {}) {
  const bad = state === "logged_out" || state === "qr_expired" || state === "error";
  const cfg = { state, ...(opts.patch ?? {}) };
  await sql`UPDATE channels SET status = ${bad ? "error" : "active"}, last_error = ${opts.error ?? null},
    config = (config - 'qr') || ${sql.json(cfg as never)}::jsonb,
    ${opts.number ? sql`external_id = ${opts.number}, external_name = ${"+" + opts.number},` : sql``}
    last_event_at = CASE WHEN ${state === "linked"} THEN now() ELSE last_event_at END
    WHERE id = ${channelId}`;
}

// ---------- message normalization (pure) ----------

const num = (x: any): number => (typeof x === "number" ? x : (x?.toNumber?.() ?? Number(x)));
const unwrap = (m: any): any => {
  let cur = m;
  for (let i = 0; i < 5; i++) {
    const inner = cur?.ephemeralMessage?.message ?? cur?.viewOnceMessage?.message ?? cur?.viewOnceMessageV2?.message ?? cur?.documentWithCaptionMessage?.message;
    if (!inner) break;
    cur = inner;
  }
  return cur;
};

/** The chat to answer: the phone-number JID when WhatsApp also supplies it (new "LID" addresses hide the number). */
export function chatJid(key: any): string | null {
  const jid: string | undefined = key?.remoteJid;
  if (!jid) return null;
  const alt: string | undefined = key.remoteJidAlt || key.senderPn;
  if (jid.endsWith("@lid") && alt?.endsWith("@s.whatsapp.net")) return alt;
  return jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid") ? jid : null; // groups, broadcasts, newsletters: not handled
}
const phoneOf = (jid: string) => (jid.endsWith("@s.whatsapp.net") ? `+${jid.split("@")[0].split(":")[0]}` : undefined);

/** Text of a message as the owner or customer wrote it (also for media captions). */
export function messageText(message: any): string {
  const m = unwrap(message) ?? {};
  return (m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.documentMessage?.caption || m.videoMessage?.caption || m.buttonsResponseMessage?.selectedDisplayText || m.listResponseMessage?.title || m.templateButtonReplyMessage?.selectedDisplayText || "").toString();
}

const mediaRef = (t: "audio" | "image" | "document", x: any) =>
  JSON.stringify({ t, k: Buffer.from(x.mediaKey).toString("base64"), p: x.directPath, u: x.url, l: num(x.fileLength) || undefined });

export function normalizeWaMessage(msg: any): Omit<InboundMessage, "projectId" | "channelId"> | null {
  const jid = chatJid(msg?.key);
  const id: string | undefined = msg?.key?.id;
  if (!jid || !id || !msg.message) return null;
  const ts = num(msg.messageTimestamp);
  const base = {
    channel: "whatsapp_qr" as const,
    customerExternalId: jid,
    customerName: typeof msg.pushName === "string" ? msg.pushName.trim().slice(0, 120) || undefined : undefined,
    phone: phoneOf(jid),
    externalMessageId: id,
    timestamp: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : new Date(),
  };
  const m = unwrap(msg.message);
  const text = messageText(m);
  if (m.imageMessage?.mediaKey && m.imageMessage.directPath) return { ...base, type: "image", content: text, mediaRef: mediaRef("image", m.imageMessage), mediaMime: m.imageMessage.mimetype || "image/jpeg" };
  if (m.audioMessage?.mediaKey && m.audioMessage.directPath) return { ...base, type: "voice", content: "", mediaRef: mediaRef("audio", m.audioMessage), mediaMime: m.audioMessage.mimetype || "audio/ogg" };
  if (m.documentMessage?.mediaKey && m.documentMessage.directPath) {
    return { ...base, type: "file", content: text, mediaRef: mediaRef("document", m.documentMessage), mediaMime: m.documentMessage.mimetype || "application/octet-stream", mediaName: m.documentMessage.fileName };
  }
  if (text) return { ...base, type: "text", content: text };
  if (m.contactMessage) {
    const tel = String(m.contactMessage.vcard || "").match(/TEL[^:]*:([+\d\s()-]{6,})/)?.[1]?.trim();
    return { ...base, type: "contact", content: `${m.contactMessage.displayName ?? ""} ${tel ?? ""}`.trim(), phone: tel ? tel.replace(/[^\d+]/g, "") : undefined };
  }
  if (m.locationMessage) {
    const l = m.locationMessage;
    return { ...base, type: "text", content: `📍 ${[l.name, l.address].filter(Boolean).join(", ") || "Location"} (${l.degreesLatitude}, ${l.degreesLongitude})` };
  }
  return null; // reactions, stickers, video, protocol messages ...
}

// ---------- sessions (worker) ----------

interface Session {
  channelId: string;
  sock: WaSocket | null;
  open: boolean;
  linked: boolean;
  generation: number;
  retry: number;
  timer?: ReturnType<typeof setTimeout>;
  stopped: boolean;
}
const sessions = new Map<string, Session>();
const WORKER_ID = randomBytes(6).toString("hex");
let managerActive = false;

/** Ids of messages this process sent, so the echo of our own messages is not mistaken for the owner typing on the phone. */
const ownSent = new Set<string>();
function rememberSent(id: string | null | undefined) {
  if (!id) return;
  ownSent.add(id);
  if (ownSent.size > 500) ownSent.delete(ownSent.values().next().value as string);
}

const stale = (ts: number) => ts > 0 && Date.now() / 1000 - ts > 3600;

/** Handle one incoming WhatsApp message (exported for tests). */
export async function processWaMessage(channel: { id: string; project_id: string }, msg: any, opts: { ownerDelayMs?: number } = {}): Promise<string> {
  const jid = chatJid(msg?.key);
  if (!jid || !msg?.message) return "ignored";
  if (msg.key.fromMe) return handleOwnerMessage(channel, jid, msg, opts.ownerDelayMs ?? 4000);
  if (stale(num(msg.messageTimestamp))) return "stale";
  const norm = normalizeWaMessage(msg);
  if (!norm) return "ignored";
  const r = await ingest({ ...norm, projectId: channel.project_id, channelId: channel.id });
  await sql`UPDATE channels SET last_event_at = now() WHERE id = ${channel.id}`;
  return r.status;
}

/** The owner wrote in a chat from the phone: stop answering that customer until the owner hands the chat back. */
async function handleOwnerMessage(channel: { id: string; project_id: string }, jid: string, msg: any, delayMs: number): Promise<string> {
  const id: string = msg.key.id;
  if (delayMs) await new Promise((r) => setTimeout(r, delayMs)); // our own send may not be registered yet
  if (!id || ownSent.has(id)) return "own";
  const [known] = await sql`SELECT 1 FROM messages WHERE project_id = ${channel.project_id} AND external_id = ${`out:${id}`}`;
  if (known) return "own";
  const [conv] = await sql`SELECT c.id FROM customers cu JOIN conversations c ON c.customer_id = cu.id
    WHERE cu.project_id = ${channel.project_id} AND cu.channel = 'whatsapp_qr' AND cu.external_id = ${jid}`;
  if (!conv) return "ignored"; // the owner started a chat of their own: not ours
  const text = messageText(msg.message) || "[media]";
  await sql`INSERT INTO messages (project_id, conversation_id, direction, sender, type, content, external_id)
    VALUES (${channel.project_id}, ${conv.id}, 'out', 'owner', 'text', ${text.slice(0, 8000)}, ${`out:${id}`}) ON CONFLICT DO NOTHING`;
  await sql`UPDATE conversations SET mode = 'human', needs_human = false, last_message_at = now() WHERE id = ${conv.id}`;
  await cancelFollowups(conv.id);
  return "owner";
}

async function stopSession(id: string) {
  const s = sessions.get(id);
  if (!s) return;
  s.stopped = true;
  clearTimeout(s.timer);
  try {
    s.sock?.end(undefined);
  } catch {
    /* already closed */
  }
  sessions.delete(id);
}

function scheduleReconnect(s: Session, immediate = false) {
  if (s.stopped) return;
  try {
    s.sock?.end(undefined);
  } catch {
    /* ignore */
  }
  s.sock = null;
  const delay = immediate ? 300 : Math.min(60_000, 2000 * 2 ** Math.min(s.retry, 5));
  s.retry++;
  s.timer = setTimeout(() => {
    if (!s.stopped) void connectSocket(s);
  }, delay);
}

async function connectSocket(s: Session) {
  const gen = ++s.generation;
  try {
    const auth = await loadDbAuthState(s.channelId);
    if (s.stopped || gen !== s.generation) return; // stopped (or replaced) while the saved login was loading: do not open a socket for it
    const sock = await (socketFactory ?? realSocket)(auth, s.channelId);
    if (s.stopped || gen !== s.generation) {
      sock.end(undefined);
      return;
    }
    s.sock = sock;
    s.open = false;
    sock.ev.on("creds.update", () => void auth.saveCreds().catch((e) => reportError(e, { where: "wa_qr.creds" })));
    // Connection events are applied one after another, in the order WhatsApp sent them: a slow QR write must never land after "open".
    let connectionEvents: Promise<unknown> = Promise.resolve();
    sock.ev.on("connection.update", (u) => {
      connectionEvents = connectionEvents.then(() => onConnectionUpdate(s, gen, u)).catch((e) => reportError(e, { where: "wa_qr.connection" }));
    });
    sock.ev.on("messages.upsert", (m) => void onUpsert(s, gen, m).catch((e) => reportError(e, { where: "wa_qr.message" })));
  } catch (e) {
    const msg = (e as Error).message;
    await reportError(e, { where: "wa_qr.start", channelId: s.channelId });
    if (msg.startsWith("whatsapp_qr_library")) {
      await patchChannel(s.channelId, "error", { error: msg });
      await stopSession(s.channelId);
      return;
    }
    scheduleReconnect(s);
  }
}

async function onConnectionUpdate(s: Session, gen: number, u: { connection?: string; qr?: string; lastDisconnect?: { error?: any } }) {
  if (s.stopped || gen !== s.generation) return;
  if (u.qr) {
    await sql`UPDATE channels SET config = config || ${sql.json({ state: "pairing", qr: u.qr })}::jsonb, status = 'active', last_error = NULL WHERE id = ${s.channelId}`;
    return;
  }
  if (u.connection === "open") {
    s.open = true;
    s.linked = true;
    s.retry = 0;
    const number = String(s.sock?.user?.id ?? "").split("@")[0].split(":")[0];
    try {
      await patchChannel(s.channelId, "linked", { number: /^\d{5,20}$/.test(number) ? number : undefined, patch: { phone: number } });
    } catch (e) {
      if ((e as { code?: string }).code === "23505") {
        await patchChannel(s.channelId, "error", { error: "This WhatsApp number is already connected to another bot." });
        await s.sock?.logout().catch(() => {});
        await stopSession(s.channelId);
        return;
      }
      throw e;
    }
    log.info("whatsapp qr linked", { channelId: s.channelId });
    return;
  }
  if (u.connection !== "close") return;
  s.open = false;
  const code: number | undefined = u.lastDisconnect?.error?.output?.statusCode;
  const DR = (await loadBaileys().catch(() => null))?.DisconnectReason ?? { loggedOut: 401, restartRequired: 515, connectionReplaced: 440, forbidden: 403 };
  if (code === DR.loggedOut) {
    await clearAuthState(s.channelId);
    await patchChannel(s.channelId, "logged_out", { error: "WhatsApp unlinked this device. Link it again with a new QR code." });
    await stopSession(s.channelId);
  } else if (code === DR.connectionReplaced) {
    await patchChannel(s.channelId, "error", { error: "This WhatsApp session was opened somewhere else (another SlotFlow worker?). Make sure only one worker runs, then link again." });
    await stopSession(s.channelId);
  } else if (code === DR.forbidden) {
    await patchChannel(s.channelId, "error", { error: "WhatsApp refused the connection. The number may be restricted." });
    await stopSession(s.channelId);
  } else if (code === DR.restartRequired) {
    scheduleReconnect(s, true); // normal right after scanning the QR code
  } else if (!s.linked) {
    const reason = String(u.lastDisconnect?.error?.message ?? "");
    if (/qr/i.test(reason)) await patchChannel(s.channelId, "qr_expired", { error: "The QR code expired before it was scanned. Press “New QR code”." });
    else await patchChannel(s.channelId, "error", { error: `This server cannot reach WhatsApp (${reason.slice(0, 120) || "connection failed"}). Check the internet connection and firewall, then press “New QR code”.` });
    await stopSession(s.channelId);
  } else {
    await patchChannel(s.channelId, "connecting", { error: null, patch: {} });
    scheduleReconnect(s);
  }
}

async function onUpsert(s: Session, gen: number, m: { messages?: any[]; type?: string }) {
  if (s.stopped || gen !== s.generation || m.type !== "notify") return; // "append" = history, not new messages
  const [ch] = await sql`SELECT id, project_id FROM channels WHERE id = ${s.channelId}`;
  if (!ch) return;
  for (const msg of m.messages ?? []) {
    try {
      await processWaMessage(ch as never, msg);
    } catch (e) {
      await reportError(e, { where: "wa_qr.process", channelId: s.channelId });
    }
  }
}

/**
 * Called by the worker every few seconds: starts a socket for every linked/pairing channel, applies dashboard
 * commands (new QR code, log out) and drops sessions of channels that were removed. One lease per channel keeps two
 * workers from holding the same WhatsApp session (WhatsApp would disconnect both).
 */
export async function syncWhatsappQrSessions(): Promise<void> {
  managerActive = true;
  if (!env.whatsappQrEnabled) {
    for (const id of [...sessions.keys()]) await stopSession(id);
    return;
  }
  const rows = await sql`SELECT * FROM channels WHERE type = 'whatsapp_qr'`;
  const ids = new Set(rows.map((r) => r.id as string));
  for (const id of [...sessions.keys()]) if (!ids.has(id)) await stopSession(id);

  for (const row of rows) {
    const id = row.id as string;
    const cfg = (row.config ?? {}) as { state?: State; command?: string };
    const until = new Date(Date.now() + 60_000);
    const leased = await sql`UPDATE channels SET config = config || ${sql.json({ lease_owner: WORKER_ID, lease_until: until.toISOString() })}::jsonb
      WHERE id = ${id} AND (config->>'lease_owner' = ${WORKER_ID} OR config->>'lease_until' IS NULL OR (config->>'lease_until')::timestamptz < now()) RETURNING id`;
    if (!leased.length) {
      await stopSession(id); // another worker owns it
      continue;
    }
    const s = sessions.get(id);

    if (cfg.command === "logout") {
      if (s?.open) await s.sock?.logout().catch(() => {});
      await stopSession(id);
      await sql`DELETE FROM channels WHERE id = ${id}`;
      continue;
    }
    if (cfg.command === "restart") {
      await stopSession(id);
      await clearAuthState(id);
      await sql`UPDATE channels SET config = (config - 'command' - 'qr') || '{"state":"pairing"}'::jsonb, status = 'active', last_error = NULL, external_id = NULL WHERE id = ${id}`;
    } else if (cfg.state === "logged_out" || cfg.state === "qr_expired" || cfg.state === "error") {
      continue; // waits for the owner to press "link again"
    }
    if (!sessions.has(id)) {
      if (sessions.size >= env.whatsappQrMaxSessions) continue;
      const fresh: Session = { channelId: id, sock: null, open: false, linked: cfg.state === "linked" || cfg.state === "connecting", generation: 0, retry: 0, stopped: false };
      sessions.set(id, fresh);
      void connectSocket(fresh);
    }
  }
}

export async function stopAllWhatsappQrSessions() {
  for (const id of [...sessions.keys()]) await stopSession(id);
  managerActive = false;
}

// ---------- adapter ----------

const MAX_OUT_PER_HOUR = 250;

async function sendNow(s: Session, jid: string, text: string): Promise<string | undefined> {
  let last: string | undefined;
  for (const part of splitMessage(text, 3500)) {
    const r = await s.sock!.sendMessage(jid, { text: part });
    const id = r?.key?.id ?? undefined;
    rememberSent(id);
    last = id ?? last;
  }
  return last;
}

export const whatsappQrAdapter: ChannelAdapter = {
  async sendText(ch: ChannelRow, jid: string, text: string) {
    const rl = await rateLimit(`waqr-out:${ch.id}`, MAX_OUT_PER_HOUR, 3600);
    if (!rl.ok) throw new Error("whatsapp_qr_hourly_limit: too many messages this hour; paused to protect the number");
    const s = sessions.get(ch.id);
    if (s?.open && s.sock) return sendNow(s, jid, text);
    // The dashboard (web process) has no WhatsApp connection: hand the message to the worker, which owns it.
    if (!managerActive) {
      await enqueue("wa_qr.send", { channelId: ch.id, jid, text });
      return undefined;
    }
    throw new Error("whatsapp_qr_not_connected"); // the reply job is retried shortly
  },
  async sendTyping(ch: ChannelRow, jid: string) {
    const s = sessions.get(ch.id);
    if (!s?.open || !s.sock) return;
    try {
      await s.sock.sendPresenceUpdate("composing", jid);
    } catch {
      /* non-critical */
    }
  },
  async downloadMedia(_ch: ChannelRow, ref: string) {
    let r: { t: "audio" | "image" | "document"; k: string; p: string; u?: string; l?: number };
    try {
      r = JSON.parse(ref);
    } catch {
      throw new Error("bad_media_ref");
    }
    if (!["audio", "image", "document"].includes(r.t) || !r.k || !r.p) throw new Error("bad_media_ref");
    if (r.l && r.l > 20 * 1024 * 1024) throw new Error("file_too_large");
    if (r.u) {
      const host = new URL(r.u).hostname;
      if (!/(^|\.)(whatsapp\.net|whatsapp\.com)$/i.test(host)) throw new Error("media_url_not_allowed");
    }
    const b = await loadBaileys();
    const stream = await b.downloadContentFromMessage({ mediaKey: Buffer.from(r.k, "base64"), directPath: r.p, url: r.u }, r.t);
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of stream) {
      size += c.length;
      if (size > 20 * 1024 * 1024) throw new Error("file_too_large");
      chunks.push(c);
    }
    return { buf: Buffer.concat(chunks), filename: r.t === "audio" ? "voice.ogg" : r.t === "image" ? "photo.jpg" : "file" };
  },
};

/** Worker job: send a message that was queued by the web process (dashboard "write as owner"). */
export async function sendQueuedWaMessage(p: { channelId: string; jid: string; text: string }) {
  const [ch] = await sql`SELECT * FROM channels WHERE id = ${p.channelId} AND type = 'whatsapp_qr'`;
  if (!ch) return;
  await whatsappQrAdapter.sendText(ch as unknown as ChannelRow, p.jid, p.text);
}

// ---------- dashboard (web process) ----------

async function workerAlive() {
  const [hb] = await sql`SELECT beat_at FROM heartbeats WHERE name = 'worker'`;
  return !!hb && Date.now() - new Date(hb.beat_at).getTime() < 30_000;
}

export async function whatsappQrInfo(projectId: string) {
  const [c] = await sql`SELECT id, external_name, status, last_error, config FROM channels WHERE project_id = ${projectId} AND type = 'whatsapp_qr'`;
  if (!c) return { enabled: false as const, available: env.whatsappQrEnabled };
  const cfg = (c.config ?? {}) as { state?: State; qr?: string };
  const state: State = cfg.state ?? "pairing";
  return {
    enabled: true as const,
    available: env.whatsappQrEnabled,
    state,
    number: state === "linked" || state === "connecting" ? (c.external_name as string | null) : null,
    last_error: c.last_error as string | null,
    qr: state === "pairing" && cfg.qr ? await QRCode.toDataURL(cfg.qr, { margin: 1, width: 280 }) : null,
    worker_ok: await workerAlive(),
  };
}

/** Start linking (or start over after an error / expired code). */
export async function startWhatsappQr(projectId: string) {
  if (!env.whatsappQrEnabled) throw new HttpError(403, "whatsapp_qr_disabled");
  const [existing] = await sql`SELECT id, config FROM channels WHERE project_id = ${projectId} AND type = 'whatsapp_qr'`;
  if (existing) {
    const st = (existing.config as { state?: State }).state;
    if (st === "logged_out" || st === "qr_expired" || st === "error") {
      await sql`UPDATE channels SET config = config || '{"command":"restart"}'::jsonb WHERE id = ${existing.id}`;
    }
  } else {
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM channels WHERE type = 'whatsapp_qr'`;
    if (n >= env.whatsappQrMaxSessions) throw new HttpError(409, "whatsapp_qr_capacity");
    await sql`INSERT INTO channels (project_id, type, config) VALUES (${projectId}, 'whatsapp_qr', '{"state":"pairing"}'::jsonb)`;
    await audit(projectId, "owner", "channel.whatsapp_qr.started");
  }
  return whatsappQrInfo(projectId);
}

/** Unlink: the worker logs the device out of WhatsApp (so it disappears from "Linked devices"); then the channel is removed. */
export async function disconnectWhatsappQr(projectId: string) {
  const [c] = await sql`SELECT id, config FROM channels WHERE project_id = ${projectId} AND type = 'whatsapp_qr'`;
  if (!c) return;
  if ((c.config as { state?: State }).state === "linked" && (await workerAlive())) {
    await sql`UPDATE channels SET config = config || '{"command":"logout"}'::jsonb WHERE id = ${c.id}`;
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      const [still] = await sql`SELECT 1 FROM channels WHERE id = ${c.id}`;
      if (!still) break;
    }
  }
  await sql`DELETE FROM channels WHERE id = ${c.id}`;
  await audit(projectId, "owner", "channel.whatsapp_qr.disconnected");
}
