import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ImapFlow } from "imapflow";
import { simpleParser, type ParsedMail } from "mailparser";
import nodemailer from "nodemailer";
import { z } from "zod";
import { isImplicitTls, mailPreset } from "@/lib/email-presets";
import { decrypt, encrypt } from "../crypto";
import { sql } from "../db";
import { env } from "../env";
import { jittered, loadTestMode } from "../load-test";
import { ingest } from "../engine/pipeline";
import { HttpError } from "../http";
import { log, reportError } from "../logger";
import { audit, getProject } from "../projects";
import { rateLimit } from "../ratelimit";
import { isPrivateAddress } from "../safe-fetch";
import { buildContent, cleanSubject, isAutomatedMail, normalizeAddress, replySubject, stripQuotedReply } from "./email-parse";
import type { ChannelAdapter, ChannelRow } from "./types";

/**
 * Email channel. The owner connects a mailbox (IMAP to read, SMTP to answer; an app password, no public URL needed).
 * The worker checks the inbox every EMAIL_POLL_SECONDS; every new message becomes a customer message, the AI answers by email in the same thread.
 */

export interface EmailCreds {
  address: string;
  user: string;
  pass: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
}

const PORTS = new Set([25, 143, 465, 587, 993, 2525]);
const MAX_PER_POLL = 20;
const MAX_MAIL_BYTES = 2_000_000;

export const connectSchema = z.object({
  address: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(300),
  user: z.string().trim().max(200).optional(),
  imapHost: z.string().trim().toLowerCase().max(200).optional(),
  imapPort: z.number().int().min(1).max(65535).optional(),
  smtpHost: z.string().trim().toLowerCase().max(200).optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
});

// ---------- connections (replaceable in tests) ----------

interface MailTransport {
  sendMail(opts: Record<string, unknown>): Promise<{ messageId?: string }>;
  verify(): Promise<unknown>;
}
interface Overrides {
  smtp?: (c: EmailCreds) => MailTransport;
}
const overrides: Overrides = {};
export function setEmailOverride(o: Overrides | null) {
  overrides.smtp = o?.smtp;
}

let fakeMailSeq = 0;
function smtpTransport(c: EmailCreds): MailTransport {
  if (overrides.smtp) return overrides.smtp(c);
  // Load-test mode: mail is "sent" after an SMTP-like delay and never leaves the process.
  if (loadTestMode())
    return {
      sendMail: async () => (await jittered(200), { messageId: `<load-test-${++fakeMailSeq}@slotflow.invalid>` }),
      verify: async () => true,
    };
  return nodemailer.createTransport({
    host: c.smtpHost,
    port: c.smtpPort,
    secure: isImplicitTls(c.smtpPort),
    requireTLS: !isImplicitTls(c.smtpPort) && c.smtpPort !== 25 && c.smtpPort !== 2525,
    auth: { user: c.user, pass: c.pass },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  }) as unknown as MailTransport;
}

function imapClient(c: EmailCreds) {
  return new ImapFlow({
    host: c.imapHost,
    port: c.imapPort,
    secure: isImplicitTls(c.imapPort),
    doSTARTTLS: isImplicitTls(c.imapPort) ? false : undefined,
    auth: { user: c.user, pass: c.pass },
    logger: false,
    emitLogs: false,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
  });
}

/** SSRF guard: mail hosts are owner-supplied, so they may not point into the private network (unless explicitly allowed). */
export async function assertMailHost(host: string, port: number) {
  if (!PORTS.has(port)) throw new HttpError(400, "email_host_not_allowed");
  if (!/^[a-z0-9.-]+$/i.test(host) || host.length > 200) throw new HttpError(400, "email_host_not_allowed");
  if (env.emailAllowPrivateHosts) return;
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new HttpError(400, "email_host_not_allowed");
}

function credsOf(c: ChannelRow): EmailCreds {
  return JSON.parse(decrypt(c.credentials_enc!)) as EmailCreds;
}

// ---------- connect / disconnect / health ----------

function resolveCreds(input: z.infer<typeof connectSchema>): EmailCreds {
  const preset = mailPreset(input.address);
  const domain = input.address.split("@")[1];
  const imapHost = input.imapHost || preset?.imapHost || `imap.${domain}`;
  const smtpHost = input.smtpHost || preset?.smtpHost || `smtp.${domain}`;
  return {
    address: input.address,
    user: input.user || input.address,
    pass: input.password,
    imapHost,
    imapPort: input.imapPort || preset?.imapPort || 993,
    smtpHost,
    smtpPort: input.smtpPort || preset?.smtpPort || 465,
  };
}

/** Logs in over IMAP (and returns the inbox position) and verifies SMTP. Throws HttpError with a specific code. */
async function checkCreds(c: EmailCreds): Promise<{ uidNext: number; uidValidity: string }> {
  await assertMailHost(c.imapHost, c.imapPort);
  await assertMailHost(c.smtpHost, c.smtpPort);
  const imap = imapClient(c);
  imap.on("error", () => {});
  let pos: { uidNext: number; uidValidity: string };
  try {
    await imap.connect();
    const lock = await imap.getMailboxLock("INBOX");
    try {
      const mb = imap.mailbox;
      if (!mb) throw new Error("no mailbox");
      pos = { uidNext: mb.uidNext, uidValidity: String(mb.uidValidity) };
    } finally {
      lock.release();
    }
  } catch (e) {
    throw new HttpError(400, "email_login_failed", describe(e));
  } finally {
    await imap.logout().catch(() => {});
  }
  try {
    await smtpTransport(c).verify();
  } catch (e) {
    throw new HttpError(400, "email_smtp_failed", describe(e));
  }
  return pos;
}

function describe(e: unknown): string {
  const x = e as { responseText?: string; message?: string; code?: string };
  return String(x.responseText || x.message || x.code || "error").slice(0, 300);
}

export async function connectEmail(projectId: string, raw: z.infer<typeof connectSchema>) {
  const c = resolveCreds(raw);
  const [other] = await sql`SELECT project_id FROM channels WHERE type = 'email' AND external_id = ${c.address} AND project_id <> ${projectId}`;
  if (other) throw new HttpError(409, "email_already_connected_elsewhere");
  const pos = await checkCreds(c);
  // Only mail that arrives from now on is handled: the existing inbox history is never answered.
  const config = { last_uid: pos.uidNext - 1, uid_validity: pos.uidValidity, next_poll_at: new Date().toISOString(), imapHost: c.imapHost, imapPort: c.imapPort, smtpHost: c.smtpHost, smtpPort: c.smtpPort };
  const [existing] = await sql`SELECT id FROM channels WHERE project_id = ${projectId} AND type = 'email'`;
  if (existing) {
    await sql`UPDATE channels SET credentials_enc = ${encrypt(JSON.stringify(c))}, external_id = ${c.address}, external_name = ${c.address},
      config = ${sql.json(config)}::jsonb, status = 'active', last_error = NULL WHERE id = ${existing.id}`;
  } else {
    await sql`INSERT INTO channels (project_id, type, credentials_enc, external_id, external_name, config)
      VALUES (${projectId}, 'email', ${encrypt(JSON.stringify(c))}, ${c.address}, ${c.address}, ${sql.json(config)}::jsonb)`;
  }
  await audit(projectId, "owner", "channel.email.connected", { address: c.address });
  return emailInfo(projectId);
}

export async function disconnectEmail(projectId: string) {
  await sql`DELETE FROM channels WHERE project_id = ${projectId} AND type = 'email'`;
  await audit(projectId, "owner", "channel.email.disconnected");
}

/** What the dashboard shows. Never includes the password. */
export async function emailInfo(projectId: string) {
  const [c] = await sql`SELECT external_name, status, last_error, last_event_at, config FROM channels WHERE project_id = ${projectId} AND type = 'email'`;
  if (!c) return { enabled: false as const };
  const cfg = c.config as Record<string, unknown>;
  return {
    enabled: true as const,
    address: c.external_name as string,
    status: c.status as string,
    last_error: c.last_error as string | null,
    last_event_at: c.last_event_at as string | null,
    imapHost: cfg.imapHost as string,
    smtpHost: cfg.smtpHost as string,
    poll_seconds: env.emailPollSeconds,
  };
}

export async function emailHealth(projectId: string) {
  const [c] = await sql`SELECT * FROM channels WHERE project_id = ${projectId} AND type = 'email'`;
  if (!c) throw new HttpError(404, "not_found");
  try {
    await checkCreds(credsOf(c as unknown as ChannelRow));
    await sql`UPDATE channels SET status = 'active', last_error = NULL WHERE id = ${c.id}`;
    return { ok: true, lastError: null as string | null };
  } catch (e) {
    const msg = e instanceof HttpError ? `${e.code}: ${e.message}` : describe(e);
    await sql`UPDATE channels SET status = 'error', last_error = ${msg.slice(0, 300)} WHERE id = ${c.id}`;
    return { ok: false, lastError: msg };
  }
}

// ---------- inbound ----------

export type InboundResult = "queued" | "ignored" | "duplicate" | "rate_limited" | "human_mode";

/** Turn one parsed email into a customer message. Exported for tests. */
export async function processInboundMail(channel: ChannelRow, mail: ParsedMail, uid: number): Promise<InboundResult> {
  const own = channel.external_id ?? "";
  const from = mail.from?.value?.[0];
  if (!from?.address) return "ignored";
  const addr = normalizeAddress(from.address);
  if (isAutomatedMail(mail.headers, addr, own)) return "ignored";

  // A sender can only start so many conversations per day: protects the AI quota and stops ping-pong with other bots.
  const rl = await rateLimit(`email-in:${channel.project_id}:${addr}`, 30, 86400);
  if (!rl.ok) return "rate_limited";

  const subject = cleanSubject(mail.subject);
  const body = stripQuotedReply(mail.text || "");
  const attachments = (mail.attachments || []).map((a) => a.filename || "attachment");
  const inThread = !!mail.inReplyTo;
  const content = buildContent(subject, body, attachments, inThread);
  if (!content.trim()) return "ignored";

  const messageId = mail.messageId || `uid:${channel.id}:${uid}`;
  const r = await ingest({
    projectId: channel.project_id,
    channelId: channel.id,
    channel: "email",
    customerExternalId: addr,
    customerName: from.name?.trim() || undefined,
    type: "text",
    content,
    externalMessageId: messageId,
    timestamp: mail.date ?? new Date(),
  });
  if (r.conversationId && r.status !== "duplicate") {
    const refs = [...(Array.isArray(mail.references) ? mail.references : mail.references ? [mail.references] : []), messageId].slice(-10);
    await sql`UPDATE conversations SET meta = meta || ${sql.json({ email_subject: subject || null, email_message_id: mail.messageId || null, email_references: refs })}::jsonb WHERE id = ${r.conversationId}`;
  }
  await sql`UPDATE channels SET last_event_at = now() WHERE id = ${channel.id}`;
  return r.status === "queued" ? "queued" : r.status === "duplicate" ? "duplicate" : r.status === "human_mode" ? "human_mode" : r.status === "rate_limited" ? "rate_limited" : "ignored";
}

/** Fetch and process new mail of one channel. Returns the number of messages handled. */
async function pollEmailChannel(channel: ChannelRow): Promise<number> {
  const leaseUntil = new Date(Date.now() + 3 * 60_000);
  // Atomic lease: two workers never read the same mailbox at once.
  const got = await sql`UPDATE channels SET config = jsonb_set(config, '{lease_until}', to_jsonb(${leaseUntil.toISOString()}::text))
    WHERE id = ${channel.id} AND (config->>'lease_until' IS NULL OR (config->>'lease_until')::timestamptz < now()) RETURNING config`;
  if (!got.length) return 0;
  const cfg = got[0].config as { last_uid?: number; uid_validity?: string };
  const creds = credsOf(channel);
  let handled = 0;
  const imap = imapClient(creds);
  imap.on("error", () => {});
  let nextCfg: Record<string, unknown> = {};
  try {
    await assertMailHost(creds.imapHost, creds.imapPort);
    await imap.connect();
    const lock = await imap.getMailboxLock("INBOX");
    const fetched: { uid: number; source: Buffer }[] = [];
    try {
      const mb = imap.mailbox;
      if (!mb) throw new Error("no mailbox");
      const validity = String(mb.uidValidity);
      let last = cfg.last_uid ?? mb.uidNext - 1;
      if (cfg.uid_validity && cfg.uid_validity !== validity) {
        // The server renumbered the mailbox: start over from "now" instead of re-answering old mail.
        last = mb.uidNext - 1;
        nextCfg = { uid_validity: validity, last_uid: last };
      } else if (!cfg.uid_validity) {
        nextCfg = { uid_validity: validity };
      }
      if (mb.uidNext - 1 > last) {
        for await (const m of imap.fetch(`${last + 1}:*`, { uid: true, size: true, source: { maxLength: MAX_MAIL_BYTES } }, { uid: true })) {
          if (m.uid <= last) continue; // "N:*" always includes the newest message, even when it is older than N
          fetched.push({ uid: m.uid, source: (m.size ?? 0) > MAX_MAIL_BYTES ? Buffer.alloc(0) : (m.source ?? Buffer.alloc(0)) });
          if (fetched.length >= MAX_PER_POLL) break;
        }
      }
    } finally {
      lock.release();
    }
    fetched.sort((a, b) => a.uid - b.uid);
    let cursor = (nextCfg.last_uid as number | undefined) ?? cfg.last_uid ?? 0;
    for (const m of fetched) {
      try {
        if (m.source.length) {
          const mail = await simpleParser(m.source);
          const res = await processInboundMail(channel, mail, m.uid);
          if (res === "queued" || res === "human_mode") handled++;
        }
      } catch (e) {
        await reportError(e, { where: "email.process", channel: channel.id, uid: m.uid });
      }
      cursor = m.uid; // a message that fails once is skipped, never retried forever
      nextCfg = { ...nextCfg, last_uid: cursor };
    }
    await sql`UPDATE channels SET status = 'active', last_error = NULL WHERE id = ${channel.id}`;
    nextCfg = { ...nextCfg, next_poll_at: new Date(Date.now() + env.emailPollSeconds * 1000).toISOString() };
  } catch (e) {
    const msg = describe(e);
    log.warn("email poll failed", { channel: channel.id, error: msg });
    await sql`UPDATE channels SET status = 'error', last_error = ${msg} WHERE id = ${channel.id}`;
    // Back off after a failure (wrong password, server down): no hammering the mail provider.
    nextCfg = { ...nextCfg, next_poll_at: new Date(Date.now() + 5 * 60_000).toISOString() };
  } finally {
    await imap.logout().catch(() => {});
    await sql`UPDATE channels SET config = (config - 'lease_until') || ${sql.json(nextCfg)}::jsonb WHERE id = ${channel.id}`;
  }
  return handled;
}

/** Worker entry: poll every connected mailbox that is due. */
export async function pollEmailOnce(): Promise<number> {
  const due = await sql`SELECT * FROM channels WHERE type = 'email' AND status IN ('active','error')
    AND (config->>'next_poll_at' IS NULL OR (config->>'next_poll_at')::timestamptz <= now()) LIMIT 20`;
  let n = 0;
  for (const c of due) n += await pollEmailChannel(c as unknown as ChannelRow);
  return n;
}

// ---------- outbound ----------

async function sendEmailReply(channel: ChannelRow, to: string, text: string): Promise<string | undefined> {
  const creds = credsOf(channel);
  const [conv] = await sql`SELECT c.meta FROM customers cu JOIN conversations c ON c.customer_id = cu.id
    WHERE cu.project_id = ${channel.project_id} AND cu.channel = 'email' AND cu.external_id = ${normalizeAddress(to)}`;
  const meta = (conv?.meta ?? {}) as { email_subject?: string | null; email_message_id?: string | null; email_references?: string[] };
  const p = await getProject(channel.project_id);
  const info = await smtpTransport(creds).sendMail({
    from: { name: p?.name ?? "", address: creds.address },
    to,
    subject: replySubject(meta.email_subject),
    text,
    inReplyTo: meta.email_message_id || undefined,
    references: meta.email_references?.length ? meta.email_references : undefined,
    // RFC 3834: tells other autoresponders not to answer this message (prevents mail loops).
    headers: { "Auto-Submitted": "auto-replied", "X-Auto-Response-Suppress": "All" },
  });
  return info.messageId;
}

export const emailAdapter: ChannelAdapter = {
  sendText: (channel, chatId, text) => sendEmailReply(channel, chatId, text),
  async sendTyping() {},
  async downloadMedia() {
    throw new Error("no_media_in_email_channel");
  },
};
