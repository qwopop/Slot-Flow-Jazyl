/**
 * Admin API for the dashboard. Every request is authenticated by the project's secret admin token
 * (header X-Admin-Token) and every query is scoped to that project (tenant isolation).
 */
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { adapterFor, getChannel } from "./channels";
import { connectTelegram, disconnectTelegram, telegramHealth } from "./channels/telegram-service";
import { leadChanged } from "./integrations";
import { checkBitrix, connectBitrix, disconnectBitrix, resyncBitrix, saveBitrixSettings, bitrixInfo } from "./integrations/bitrix24";
import { checkAmo, connectAmo, disconnectAmo, resyncAmo, saveAmoSettings, amoInfo } from "./integrations/amocrm";
import { notifyBotUsername } from "./notify-bot";
import { getDict } from "@/i18n";
import { SHEET_TEXT } from "./integrations/sheets-script";
import { zonedParts } from "./time";
import { buildXlsx, excelSerial } from "./xlsx";
import { buildCsv } from "./csv";
import { checkAirtable, connectAirtable, disconnectAirtable, airtableInfo, resyncAirtable } from "./integrations/airtable";
import { CHANNEL_LABELS, leadDetails, checkSheets, connectSheets, disconnectSheets, resyncSheets, sheetsInfo, startSheets } from "./integrations/google-sheets";
import { disconnectWhatsappQr, startWhatsappQr, whatsappQrInfo } from "./channels/whatsapp-qr";
import { connectViber, connectSchema as viberConnectSchema, disconnectViber, viberHealth, viberInfo } from "./channels/viber";
import { connectMeta, connectSchema as metaConnectSchema, disconnectMeta, metaHealth, metaInfo, type MetaKind } from "./channels/meta-messaging";
import { connectSchema as whatsappConnectSchema, connectWhatsapp, disconnectWhatsapp, whatsappHealth, whatsappInfo } from "./channels/whatsapp";
import { connectEmail, connectSchema as emailConnectSchema, disconnectEmail, emailHealth, emailInfo } from "./channels/email";
import { disableWebChannel, enableWebChannel, saveWebConfig, webChannelInfo, widgetConfigSchema } from "./channels/web";
import { encrypt, randomSecret } from "./crypto";
import { sql } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { projectAnalytics, usageByConversation, usageHistory } from "./engine/analytics";
import { channelLabel, describeBooking, freeSlots } from "./engine/booking";
import { testChatReset, testChatSend } from "./engine/testchat";
import { usageToday } from "./engine/usage";
import { cancelFollowups } from "./engine/followups";
import { extractFromFile } from "./knowledge/extract";
import { MODELS } from "./llm/models";
import { offeredModels } from "./llm";
import { enqueue } from "./queue";
import { rateLimit } from "./ratelimit";
import { assertPublicUrl } from "./safe-fetch";
import { audit, publicProject, rotateAdminToken, type Project } from "./projects";

type Handler = (ctx: { req: Request; p: Project; params: string[]; url: URL }) => Promise<Response | unknown>;

const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
const hoursSchema = z.record(z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]), z.array(z.tuple([hhmm, hhmm])).max(4));

const projectPatch = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().max(2000),
    ui_language: z.enum(["en", "kk", "ru"]),
    default_reply_language: z.enum(["auto", "en", "kk", "ru"]),
    timezone: z.string().max(64).refine((tz) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, "invalid timezone"),
    // Built-in models, plus whatever DEFAULT_MODEL is (e.g. an OpenRouter id like "openai/gpt-4.1-mini").
    model: z.string().refine((m) => MODELS.some((x) => x.id === m) || m === env.defaultModel, "invalid model"),
    prompt: z.string().max(100_000),
    business_info: z.record(z.string(), z.string().max(2000)),
    tone: z.string().max(200),
    night_behavior: z.string().max(2000),
    working_hours: hoursSchema,
    booking: z.strictObject({ enabled: z.boolean(), slot_minutes: z.number().int().min(10).max(480), days_ahead: z.number().int().min(1).max(60) }),
    followups: z.strictObject({
      enabled: z.boolean(),
      delays_minutes: z.array(z.number().int().min(30).max(43200)).max(5),
      quiet_start: hhmm,
      quiet_end: hhmm,
    }),
    handoff: z.strictObject({ keywords: z.array(z.string().trim().max(60)).max(30), on_unknown: z.boolean(), on_complaint: z.boolean() }),
    status: z.enum(["active", "paused"]),
    ai_enabled: z.boolean(),
  })
  .partial();

async function body<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "invalid_json");
  }
  return schema.parse(raw);
}

/** Dashboard routes of the Messenger and Instagram channels (identical apart from the channel kind). */
function metaRoutes(kind: MetaKind): Record<string, Handler> {
  return {
    [`GET channels/${kind}`]: async ({ p }) => metaInfo(kind, p.id),
    [`POST channels/${kind}`]: async ({ req, p }) => connectMeta(kind, p.id, await body(req, metaConnectSchema)),
    [`POST channels/${kind}/check`]: async ({ p }) => metaHealth(kind, p.id),
    [`DELETE channels/${kind}`]: async ({ p }) => {
      await disconnectMeta(kind, p.id);
      return { enabled: false };
    },
  };
}

/** The leads of one project, newest first, with the words the export files use in the owner's language (#232). */
async function leadExport(p: Project) {
  const rows = await sql`SELECT l.created_at, l.name, l.phone, l.request, l.status, l.fields, c.channel, c.is_test
    FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id WHERE l.project_id = ${p.id} ORDER BY l.created_at DESC`;
  const loc = (["ru", "kk", "en"].includes(p.ui_language) ? p.ui_language : "en") as "ru" | "kk" | "en";
  return {
    rows,
    text: SHEET_TEXT[loc],
    statuses: getDict(loc).dash.leads.statuses as Record<string, string>,
    testWord: { ru: "тест", kk: "тест", en: "test" }[loc],
    tz: p.timezone || "Asia/Almaty",
  };
}


type ConversationFilter = "all" | "human" | "leads" | "unread" | "test";
type ConversationQuery = { filter: ConversationFilter; q: string; limit: number; cursor?: string };
type ConversationCursor = { lastMessageAt: string | null; id: string };
type MessageQuery = { message_limit: number; message_cursor?: string };
type MessageCursor = { createdAt: string; id: string };
type LeadQuery = { limit: number; cursor?: string };
type LeadCursor = { createdAt: string; id: string };

function parseConversationQuery(url: URL): ConversationQuery {
  return z.strictObject({
    filter: z.enum(["all", "human", "leads", "unread", "test"]).default("all"),
    q: z.string().trim().max(200).default(""),
    limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(200)).default(200),
    cursor: z.string().max(512).optional(),
  }).parse({
    filter: url.searchParams.get("filter") ?? undefined,
    q: url.searchParams.get("q") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    cursor: url.searchParams.get("cursor") ?? undefined,
  });
}

function decodeConversationCursor(cursor: string, projectId: string, filter: ConversationFilter, q: string): ConversationCursor {
  try {
    const decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (decoded.projectId !== projectId || decoded.resource !== "conversations" || decoded.filter !== filter || decoded.q !== q ||
        !(decoded.lastMessageAt === null || (typeof decoded.lastMessageAt === "string" && Number.isFinite(Date.parse(decoded.lastMessageAt)))) ||
        typeof decoded.id !== "string" || !/^[0-9a-f-]{36}$/i.test(decoded.id)) throw new Error("invalid");
    return { lastMessageAt: decoded.lastMessageAt, id: decoded.id };
  } catch {
    throw new HttpError(400, "invalid_cursor");
  }
}

function conversationFilterClause(filter: ConversationFilter) {
  if (filter === "human") return sql`AND c.needs_human`;
  if (filter === "leads") return sql`AND c.has_lead`;
  if (filter === "unread") return sql`AND c.unread_count > 0`;
  if (filter === "test") return sql`AND c.is_test`;
  return sql`AND NOT c.is_test`;
}

function conversationSearchClause(q: string) {
  return q
    ? sql`AND (cu.name ILIKE ${"%" + q + "%"} OR cu.phone ILIKE ${"%" + q + "%"} OR cu.username ILIKE ${"%" + q + "%"})`
    : sql``;
}

async function queryConversations(p: Project, query: ConversationQuery, before: ConversationCursor | null, limit: number) {
  const cursorClause = !before
    ? sql``
    : before.lastMessageAt === null
      ? sql`AND c.last_message_at IS NULL AND c.id < ${before.id}::uuid`
      : sql`AND (c.last_message_at < ${before.lastMessageAt}::timestamptz OR c.last_message_at IS NULL OR (c.last_message_at = ${before.lastMessageAt}::timestamptz AND c.id < ${before.id}::uuid))`;
  return sql`
    SELECT c.id, c.channel, c.mode, c.needs_human, c.unread_count, c.has_lead, c.booked, c.is_test, c.last_message_at, to_char(c.last_message_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_last_message_at, c.language,
      cu.name, cu.username, cu.phone, cu.external_id,
      (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_text
    FROM conversations c JOIN customers cu ON cu.id = c.customer_id
    WHERE c.project_id = ${p.id} AND c.channel <> 'demo'
      ${cursorClause}
      ${conversationFilterClause(query.filter)}
      ${conversationSearchClause(query.q)}
    ORDER BY c.last_message_at DESC NULLS LAST, c.id DESC LIMIT ${limit}`;
}

function pageConversations<T extends { id: string; cursor_last_message_at: string | null }>(rows: T[], p: Project, query: ConversationQuery) {
  const hasMore = rows.length > query.limit;
  const items = hasMore ? rows.slice(0, query.limit) : rows;
  const last = items[items.length - 1];
  const next_cursor = hasMore && last
    ? Buffer.from(JSON.stringify({ projectId: p.id, resource: "conversations", filter: query.filter, q: query.q, lastMessageAt: last.cursor_last_message_at ?? null, id: last.id })).toString("base64url")
    : null;
  const publicItems = items.map((item) => Object.fromEntries(Object.entries(item).filter(([key]) => key !== "cursor_last_message_at")));
  return { items: publicItems, next_cursor };
}

async function listConversations(p: Project, url: URL) {
  const query = parseConversationQuery(url);
  const paginated = url.searchParams.has("limit") || url.searchParams.has("cursor");
  const before = query.cursor ? decodeConversationCursor(query.cursor, p.id, query.filter, query.q) : null;
  const rows = await queryConversations(p, query, before, paginated ? query.limit + 1 : 200);
  return paginated
    ? pageConversations(rows as unknown as Array<Record<string, unknown> & { id: string; cursor_last_message_at: string | null }>, p, query)
    : rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== "cursor_last_message_at")));
}

function parseMessageQuery(url: URL): MessageQuery {
  return z.strictObject({
    message_limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(500)).default(500),
    message_cursor: z.string().max(512).optional(),
  }).parse({
    message_limit: url.searchParams.get("message_limit") ?? undefined,
    message_cursor: url.searchParams.get("message_cursor") ?? undefined,
  });
}

function decodeMessageCursor(cursor: string, projectId: string, conversationId: string): MessageCursor {
  try {
    const decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!decoded || decoded.projectId !== projectId || decoded.conversationId !== conversationId ||
        typeof decoded.createdAt !== "string" || !Number.isFinite(Date.parse(decoded.createdAt)) ||
        typeof decoded.id !== "string" || !/^[0-9a-f-]{36}$/i.test(decoded.id)) throw new Error("invalid");
    return { createdAt: decoded.createdAt, id: decoded.id };
  } catch {
    throw new HttpError(400, "invalid_cursor");
  }
}

async function loadConversationMessages(projectId: string, conversationId: string, query: MessageQuery, paginated: boolean) {
  if (!paginated) {
    const messages = await sql`SELECT id, direction, sender, type, content, is_followup, created_at, (trace IS NOT NULL) AS has_trace
      FROM messages WHERE conversation_id = ${conversationId} ORDER BY created_at LIMIT 500`;
    return { messages, messages_next_cursor: null as string | null };
  }
  const before = query.message_cursor ? decodeMessageCursor(query.message_cursor, projectId, conversationId) : null;
  const rows = before
    ? await sql`SELECT id, direction, sender, type, content, is_followup, created_at, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at, (trace IS NOT NULL) AS has_trace
        FROM messages WHERE conversation_id = ${conversationId} AND (created_at, id) < (${before.createdAt}::timestamptz, ${before.id}::uuid)
        ORDER BY created_at DESC, id DESC LIMIT ${query.message_limit + 1}`
    : await sql`SELECT id, direction, sender, type, content, is_followup, created_at, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at, (trace IS NOT NULL) AS has_trace
        FROM messages WHERE conversation_id = ${conversationId}
        ORDER BY created_at DESC, id DESC LIMIT ${query.message_limit + 1}`;
  const hasMore = rows.length > query.message_limit;
  const messages = (hasMore ? rows.slice(0, query.message_limit) : rows).reverse();
  const first = messages[0];
  const messages_next_cursor = hasMore && first
    ? Buffer.from(JSON.stringify({ projectId, conversationId, createdAt: first.cursor_created_at, id: first.id })).toString("base64url")
    : null;
  const publicMessages = messages.map((message) => Object.fromEntries(Object.entries(message).filter(([key]) => key !== "cursor_created_at")));
  return { messages: publicMessages, messages_next_cursor };
}

function parseLeadQuery(url: URL): LeadQuery {
  return z.strictObject({
    limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(500)).default(500),
    cursor: z.string().max(512).optional(),
  }).parse({ limit: url.searchParams.get("limit") ?? undefined, cursor: url.searchParams.get("cursor") ?? undefined });
}

function decodeLeadCursor(cursor: string, projectId: string): LeadCursor {
  try {
    const decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (decoded.projectId !== projectId || decoded.resource !== "leads" || typeof decoded.createdAt !== "string" ||
        !Number.isFinite(Date.parse(decoded.createdAt)) || typeof decoded.id !== "string" || !/^[0-9a-f-]{36}$/i.test(decoded.id)) throw new Error("invalid");
    return { createdAt: decoded.createdAt, id: decoded.id };
  } catch {
    throw new HttpError(400, "invalid_cursor");
  }
}

async function listLeads(p: Project, url: URL) {
  const query = parseLeadQuery(url);
  const paginated = url.searchParams.has("limit") || url.searchParams.has("cursor");
  const before = query.cursor ? decodeLeadCursor(query.cursor, p.id) : null;
  const rows = before
    ? await sql`SELECT l.*, to_char(l.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at, c.channel, c.is_test FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id
        WHERE l.project_id = ${p.id} AND (l.created_at, l.id) < (${before.createdAt}::timestamptz, ${before.id}::uuid)
        ORDER BY l.created_at DESC, l.id DESC LIMIT ${query.limit + 1}`
    : await sql`SELECT l.*, to_char(l.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at, c.channel, c.is_test FROM leads l LEFT JOIN conversations c ON c.id = l.conversation_id
        WHERE l.project_id = ${p.id} ORDER BY l.created_at DESC, l.id DESC LIMIT ${paginated ? query.limit + 1 : 1000}`;
  if (!paginated) return rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== "cursor_created_at")));
  const hasMore = rows.length > query.limit;
  const items = hasMore ? rows.slice(0, query.limit) : rows;
  const last = items[items.length - 1];
  const next_cursor = hasMore && last
    ? Buffer.from(JSON.stringify({ projectId: p.id, resource: "leads", createdAt: last.cursor_created_at, id: last.id })).toString("base64url")
    : null;
  const publicItems = items.map((item) => Object.fromEntries(Object.entries(item).filter(([key]) => key !== "cursor_created_at")));
  return { items: publicItems, next_cursor };
}

const routes: Record<string, Handler> = {
  // ---------- project ----------
  "GET project": async ({ p }) => {
    // Independent queries run in parallel: with a remote database each sequential await costs a full round trip.
    const [usage, channels, dests, [counts], notifyName] = await Promise.all([
      usageToday(p),
      sql`SELECT id, type, external_name, status, last_error, last_event_at FROM channels WHERE project_id = ${p.id} AND type <> 'test'`,
      sql`SELECT id, chat_id, title, created_at FROM notification_destinations WHERE project_id = ${p.id} ORDER BY created_at`,
      sql`SELECT
      (SELECT count(*)::int FROM conversations WHERE project_id = ${p.id} AND needs_human) AS needs_human,
      (SELECT count(*)::int FROM leads WHERE project_id = ${p.id} AND status = 'new') AS new_leads,
      (SELECT count(*)::int FROM unanswered_questions WHERE project_id = ${p.id} AND NOT resolved) AS unanswered`,
      notifyBotUsername(),
    ]);
    return {
      project: publicProject(p),
      usage,
      channels,
      notification_destinations: dests,
      counts,
      // Models whose provider is configured, plus the server's DEFAULT_MODEL and this bot's current model if they are not built in.
      models: offeredModels(p.model, !!p.own_api_key_enc),
      default_model: env.defaultModel,
      notify_bot: notifyName ? { username: notifyName, link: `https://t.me/${notifyName}?start=${p.notify_code}` } : null,
      llm_provider: env.llmProvider,
      kill_switch: env.killSwitch,
    };
  },
  "PATCH project": async ({ req, p }) => {
    const data = await body(req, projectPatch);
    const keys = Object.keys(data) as (keyof typeof data)[];
    if (!keys.length) return { ok: true };
    const jsonCols = new Set(["business_info", "working_hours", "booking", "followups", "handoff"]);
    const update: Record<string, unknown> = { updated_at: new Date() };
    for (const k of keys) update[k] = jsonCols.has(k) ? sql.json(data[k] as never) : data[k];
    await sql`UPDATE projects SET ${sql(update)} WHERE id = ${p.id}`;
    await audit(p.id, "owner", "project.updated", { fields: keys });
    return { ok: true };
  },
  "POST token/rotate": async ({ p }) => ({ token: await rotateAdminToken(p.id) }),

  // ---------- price list & FAQ ----------
  "GET prices": async ({ p }) => sql`SELECT id, name, price, duration_minutes, description, category, sort FROM price_items WHERE project_id = ${p.id} ORDER BY sort, name`,
  "PUT prices": async ({ req, p }) => {
    const items = await body(
      req,
      z.array(z.strictObject({ name: z.string().trim().min(1).max(300), price: z.string().max(100).default(""), duration_minutes: z.number().int().min(0).max(1440).nullable().optional(), description: z.string().max(1000).default(""), category: z.string().max(100).default("") })).max(500),
    );
    await sql.begin(async (tx) => {
      await tx`DELETE FROM price_items WHERE project_id = ${p.id}`;
      for (const [i, it] of items.entries()) {
        await tx`INSERT INTO price_items (project_id, name, price, duration_minutes, description, category, sort)
          VALUES (${p.id}, ${it.name}, ${it.price}, ${it.duration_minutes ?? null}, ${it.description}, ${it.category}, ${i})`;
      }
    });
    return { ok: true, count: items.length };
  },
  "GET faq": async ({ p }) => sql`SELECT id, question, answer FROM faq_items WHERE project_id = ${p.id} ORDER BY sort`,
  "PUT faq": async ({ req, p }) => {
    const items = await body(req, z.array(z.strictObject({ question: z.string().trim().min(1).max(500), answer: z.string().trim().min(1).max(3000) })).max(200));
    await sql.begin(async (tx) => {
      await tx`DELETE FROM faq_items WHERE project_id = ${p.id}`;
      for (const [i, it] of items.entries()) await tx`INSERT INTO faq_items (project_id, question, answer, sort) VALUES (${p.id}, ${it.question}, ${it.answer}, ${i})`;
    });
    return { ok: true };
  },

  // ---------- knowledge base ----------
  "GET knowledge": async ({ p }) =>
    sql`SELECT id, kind, title, source, status, error, chunk_count, created_at, char_length(COALESCE(raw_text, '')) AS chars FROM knowledge_documents WHERE project_id = ${p.id} ORDER BY created_at DESC`,
  "POST knowledge": async ({ req, p }) => {
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM knowledge_documents WHERE project_id = ${p.id}`;
    if (n >= 100) throw new HttpError(400, "too_many_documents");
    const type = req.headers.get("content-type") || "";
    let doc;
    if (type.startsWith("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) throw new HttpError(400, "file_required");
      if (file.size > 15 * 1024 * 1024) throw new HttpError(400, "file_too_large");
      const buf = Buffer.from(await file.arrayBuffer());
      let text: string;
      try {
        text = await extractFromFile(file.name, file.type, buf);
      } catch (e) {
        throw new HttpError(400, (e as Error).message === "unsupported_file_type" ? "unsupported_file_type" : "file_parse_failed");
      }
      [doc] = await sql`INSERT INTO knowledge_documents (project_id, kind, title, source, raw_text) VALUES (${p.id}, 'file', ${file.name.slice(0, 200)}, ${file.name}, ${text.slice(0, 2_000_000)}) RETURNING id`;
    } else {
      const data = await body(req, z.union([z.strictObject({ url: z.string().url().max(2000) }), z.strictObject({ title: z.string().trim().min(1).max(200), text: z.string().min(1).max(500_000) })]));
      if ("url" in data) {
        try {
          await assertPublicUrl(data.url);
        } catch {
          throw new HttpError(400, "url_not_allowed");
        }
        [doc] = await sql`INSERT INTO knowledge_documents (project_id, kind, title, source) VALUES (${p.id}, 'url', ${data.url}, ${data.url}) RETURNING id`;
      } else {
        [doc] = await sql`INSERT INTO knowledge_documents (project_id, kind, title, raw_text) VALUES (${p.id}, 'text', ${data.title}, ${data.text}) RETURNING id`;
      }
    }
    await enqueue("index_document", { documentId: doc.id });
    return { ok: true, id: doc.id };
  },
  "DELETE knowledge/:id": async ({ p, params }) => {
    await sql`DELETE FROM knowledge_documents WHERE id = ${params[0]} AND project_id = ${p.id}`;
    return { ok: true };
  },
  "POST knowledge/:id/reindex": async ({ p, params }) => {
    const [d] = await sql`UPDATE knowledge_documents SET status = 'pending' WHERE id = ${params[0]} AND project_id = ${p.id} RETURNING id`;
    if (d) await enqueue("index_document", { documentId: d.id });
    return { ok: true };
  },

  // ---------- dialogs ----------
  "GET conversations": async ({ p, url }) => listConversations(p, url),
  "GET conversations/:id": async ({ p, params, url }) => {
    const query = parseMessageQuery(url);
    const [c] = await sql`SELECT c.*, cu.name, cu.username, cu.phone, cu.external_id, cu.tags FROM conversations c JOIN customers cu ON cu.id = c.customer_id
      WHERE c.id = ${params[0]} AND c.project_id = ${p.id}`;
    if (!c) throw new HttpError(404, "not_found");
    const paginated = url.searchParams.has("message_limit") || url.searchParams.has("message_cursor");
    const { messages, messages_next_cursor } = await loadConversationMessages(p.id, c.id, query, paginated);
    const leads = await sql`SELECT id, name, phone, request, status, created_at FROM leads WHERE conversation_id = ${c.id} ORDER BY created_at DESC`;
    const bookings = await sql`SELECT id, service, starts_at, status FROM bookings WHERE conversation_id = ${c.id} ORDER BY starts_at DESC`;
    const followups = await sql`SELECT id, step, run_at, status FROM followup_jobs WHERE conversation_id = ${c.id} AND status = 'scheduled'`;
    await sql`UPDATE conversations SET unread_count = 0 WHERE id = ${c.id}`;
    delete c.reply_lock_until;
    return paginated
      ? { conversation: c, messages, messages_next_cursor, leads, bookings, followups }
      : { conversation: c, messages, leads, bookings, followups };
  },
  "POST conversations/:id/takeover": async ({ p, params }) => {
    const mine = await sql`UPDATE conversations SET mode = 'human', needs_human = false WHERE id = ${params[0]} AND project_id = ${p.id} RETURNING id`;
    if (mine.length) await cancelFollowups(params[0]); // only for the caller's own conversation (#19)
    return { ok: true };
  },
  "POST conversations/:id/return": async ({ p, params }) => {
    // Return control to the bot; it does not answer old messages retroactively.
    await sql`UPDATE conversations SET mode = 'ai', needs_human = false, last_answered_in_at = now() WHERE id = ${params[0]} AND project_id = ${p.id}`;
    return { ok: true };
  },
  "POST conversations/:id/send": async ({ req, p, params }) => {
    const rawKey = req.headers.get("Idempotency-Key");
    const idempotencyKey = rawKey?.trim() ?? null;
    if (rawKey !== null && (!idempotencyKey || idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey))) {
      throw new HttpError(400, "invalid_idempotency_key");
    }
    const { text } = await body(req, z.strictObject({ text: z.string().trim().min(1).max(4000) }));
    const [c] = await sql`SELECT c.*, cu.external_id FROM conversations c JOIN customers cu ON cu.id = c.customer_id WHERE c.id = ${params[0]} AND c.project_id = ${p.id}`;
    if (!c) throw new HttpError(404, "not_found");

    // Claim before calling the provider. A concurrent retry sees the pending row and cannot send twice.
    let idempotencyRecordId: string | null = null;
    if (idempotencyKey) {
      const requestHash = createHash("sha256").update(JSON.stringify({ text })).digest("hex");
      const claim = await sql.begin(async (tx) => {
        // Completed results are replayable for seven days. Pending records are deliberately retained:
        // a provider may have accepted the message even if the application did not persist its response.
        await tx`DELETE FROM owner_message_idempotency WHERE status = 'completed' AND expires_at <= now()`;
        const [inserted] = await tx`INSERT INTO owner_message_idempotency
          (project_id, conversation_id, idempotency_key, request_hash)
          VALUES (${p.id}, ${c.id}, ${idempotencyKey}, ${requestHash})
          ON CONFLICT (project_id, conversation_id, idempotency_key) DO NOTHING
          RETURNING id`;
        if (inserted) return { kind: "claimed" as const, id: inserted.id as string };

        const [existing] = await tx`SELECT request_hash, status, response_body
          FROM owner_message_idempotency
          WHERE project_id = ${p.id} AND conversation_id = ${c.id} AND idempotency_key = ${idempotencyKey}
          FOR UPDATE`;
        if (!existing) throw new HttpError(503, "idempotency_claim_unavailable");
        if (existing.request_hash !== requestHash) throw new HttpError(409, "idempotency_key_reused");
        if (existing.status === "completed" && existing.response_body) {
          return { kind: "replay" as const, response: existing.response_body as { ok: true; id: string } };
        }
        throw new HttpError(409, "idempotency_in_progress");
      });
      if (claim.kind === "replay") return claim.response;
      idempotencyRecordId = claim.id;
    }

    const ch = c.channel_id ? await getChannel(c.channel_id) : null;
    let externalId: string | undefined;
    if (ch && ch.type !== "test" && ch.type !== "demo" && ch.type !== "web") {
      try {
        externalId = await adapterFor(ch.type).sendText(ch, c.external_id, text);
      } catch (e) {
        // Keep the key pending on provider/network errors: delivery may have succeeded remotely.
        throw new HttpError(502, "send_failed", (e as Error).message);
      }
    }

    // Persist the message and replayable result atomically after the provider call.
    const response = await sql.begin(async (tx) => {
      await tx`UPDATE conversations SET mode = 'human', needs_human = false, last_message_at = now() WHERE id = ${c.id}`;
      const [m] = await tx`INSERT INTO messages (project_id, conversation_id, direction, sender, type, content, external_id)
        VALUES (${p.id}, ${c.id}, 'out', 'owner', 'text', ${text}, ${externalId ? `out:${externalId}` : null}) RETURNING id`;
      const result = { ok: true as const, id: m.id as string };
      if (idempotencyRecordId) {
        const updated = await tx`UPDATE owner_message_idempotency
          SET status = 'completed', response_body = ${tx.json(result)}, message_id = ${m.id},
              completed_at = now(), expires_at = now() + interval '7 days'
          WHERE id = ${idempotencyRecordId} AND status = 'pending'
          RETURNING id`;
        if (!updated.length) throw new HttpError(409, "idempotency_in_progress");
      }
      return result;
    });
    await cancelFollowups(c.id);
    return response;
  },
  "GET messages/:id/trace": async ({ p, params }) => {
    const [m] = await sql`SELECT id, content, trace, created_at, tokens_in, tokens_out, cost_usd FROM messages WHERE id = ${params[0]} AND project_id = ${p.id}`;
    if (!m) throw new HttpError(404, "not_found");
    return m;
  },

  // ---------- leads ----------
  "GET leads": async ({ p, url }) => listLeads(p, url),
  "PATCH leads/:id": async ({ req, p, params }) => {
    const data = await body(
      req,
      z.strictObject({
        status: z.enum(["new", "in_progress", "won", "lost"]).optional(),
        name: z.string().trim().max(120).optional(),
        phone: z.string().trim().max(40).optional(),
        request: z.string().trim().max(1000).optional(),
      }).refine((data) => Object.keys(data).length > 0, "at least one field is required"),
    );
    const [lead] = await sql`SELECT id, customer_id FROM leads WHERE id = ${params[0]} AND project_id = ${p.id}`;
    if (!lead) throw new HttpError(404, "not_found");
    // Only the fields that were sent change; an empty string clears name/phone/request.
    await sql`UPDATE leads SET
      status = COALESCE(${data.status ?? null}, status),
      name = CASE WHEN ${data.name !== undefined} THEN NULLIF(${data.name ?? ""}, '') ELSE name END,
      phone = CASE WHEN ${data.phone !== undefined} THEN NULLIF(${data.phone ?? ""}, '') ELSE phone END,
      request = CASE WHEN ${data.request !== undefined} THEN NULLIF(${data.request ?? ""}, '') ELSE request END,
      updated_at = now() WHERE id = ${lead.id}`;
    if (lead.customer_id && (data.name !== undefined || data.phone !== undefined)) {
      await sql`UPDATE customers SET
        name = CASE WHEN ${data.name !== undefined} THEN NULLIF(${data.name ?? ""}, '') ELSE name END,
        phone = CASE WHEN ${data.phone !== undefined} THEN NULLIF(${data.phone ?? ""}, '') ELSE phone END
        WHERE id = ${lead.customer_id}`;
    }
    await leadChanged(p.id, lead.id);
    return { ok: true };
  },
  /** Excel file with the leads: readable headers in the owner's language, real dates in the project's time zone, status and channel as words. */
  "GET leads/export": async ({ p }) => {
    const { rows, text, statuses, testWord, tz } = await leadExport(p);
    const data = await buildXlsx({
      sheet: text.sheet,
      headers: text.headers.slice(1), // no technical ID column in a file for people
      widths: [20, 24, 18, 46, 16, 16, 46],
      rows: rows.map((r) => {
        const z = zonedParts(new Date(r.created_at), tz);
        const channel = CHANNEL_LABELS[r.channel ?? ""] ?? r.channel ?? "";
        return [{ serial: excelSerial(z.year, z.month, z.day, z.hour, z.minute) }, r.name ?? "", r.phone ?? "", r.request ?? "", statuses[r.status] ?? r.status, r.is_test ? `${channel} (${testWord})` : channel, leadDetails(r.fields)];
      }),
    });
    return new Response(data as BodyInit, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="leads.xlsx"` } });
  },
  /**
   * CSV file with the same leads (#232), for an agency to hand to its client or load into another tool: date, name, phone,
   * request, status and channel, in the owner's language and the project's time zone. Owner token only, like every admin route.
   */
  "GET leads/export.csv": async ({ p }) => {
    const { rows, text, statuses, testWord, tz } = await leadExport(p);
    const pad = (n: number) => String(n).padStart(2, "0");
    const csv = buildCsv(text.headers.slice(1, 7), rows.map((r) => {
      const z = zonedParts(new Date(r.created_at), tz);
      const channel = CHANNEL_LABELS[r.channel ?? ""] ?? r.channel ?? "";
      return [`${z.year}-${pad(z.month)}-${pad(z.day)} ${pad(z.hour)}:${pad(z.minute)}`, r.name ?? "", r.phone ?? "", r.request ?? "", statuses[r.status] ?? r.status, r.is_test ? `${channel} (${testWord})` : channel];
    }));
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="leads.csv"`, "Cache-Control": "no-store" } });
  },

  // ---------- bookings ----------
  "GET bookings": async ({ p }) => {
    const bookings = await sql`SELECT * FROM bookings WHERE project_id = ${p.id} AND starts_at > now() - interval '30 days' ORDER BY starts_at LIMIT 500`;
    const slots = p.booking?.enabled ? await freeSlots(p, { days: 7, limit: 40 }) : [];
    return { bookings, slots, ical_url: p.calendar_feed_token ? `${env.appUrl}/api/ical/${p.calendar_feed_token}` : null };
  },
  /** The bookings table: stable keyset pagination; the first page remains compatible with existing clients. */
  "GET bookings/log": async ({ p, url }) => {
    const params = z.strictObject({
      limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(2000)).default(2000),
      cursor: z.string().max(512).optional(),
    }).parse({ limit: url.searchParams.get("limit") ?? undefined, cursor: url.searchParams.get("cursor") ?? undefined });
    let before: { startsAt: string; id: string } | null = null;
    if (params.cursor) {
      try {
        const decoded = JSON.parse(Buffer.from(params.cursor, "base64url").toString("utf8"));
        if (!decoded || decoded.projectId !== p.id || typeof decoded.startsAt !== "string" || !Number.isFinite(Date.parse(decoded.startsAt)) || typeof decoded.id !== "string" || !/^[0-9a-f-]{36}$/i.test(decoded.id)) throw new Error("invalid");
        before = { startsAt: decoded.startsAt, id: decoded.id };
      } catch {
        throw new HttpError(400, "invalid_cursor");
      }
    }
    const rows = before
      ? await sql`SELECT b.id, b.service, b.customer_name, b.phone, b.starts_at, to_char(b.starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_starts_at, b.ends_at, b.status, b.created_at, b.conversation_id, c.channel, c.username
          FROM bookings b LEFT JOIN customers c ON c.id = b.customer_id
          WHERE b.project_id = ${p.id} AND (b.starts_at, b.id) < (${before.startsAt}::timestamptz, ${before.id}::uuid)
          ORDER BY b.starts_at DESC, b.id DESC LIMIT ${params.limit + 1}`
      : await sql`SELECT b.id, b.service, b.customer_name, b.phone, b.starts_at, to_char(b.starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_starts_at, b.ends_at, b.status, b.created_at, b.conversation_id, c.channel, c.username
          FROM bookings b LEFT JOIN customers c ON c.id = b.customer_id
          WHERE b.project_id = ${p.id} ORDER BY b.starts_at DESC, b.id DESC LIMIT ${params.limit + 1}`;
    const hasMore = rows.length > params.limit;
    const bookings = hasMore ? rows.slice(0, params.limit) : rows;
    const last = bookings[bookings.length - 1];
    const next_cursor = hasMore && last ? Buffer.from(JSON.stringify({ projectId: p.id, startsAt: last.cursor_starts_at, id: last.id })).toString("base64url") : null;
    const publicBookings = bookings.map((booking) => Object.fromEntries(Object.entries(booking).filter(([key]) => key !== "cursor_starts_at")));
    return { bookings: publicBookings, timezone: p.timezone, next_cursor };
  },
  /** Excel file, one row per booking: real dates in the project's time zone, status and channel in words. */
  "GET bookings/export": async ({ p }) => {
    const rows = await sql`SELECT b.service, b.customer_name, b.phone, b.starts_at, b.ends_at, b.status, b.created_at, c.channel, c.username
      FROM bookings b LEFT JOIN customers c ON c.id = b.customer_id
      WHERE b.project_id = ${p.id} ORDER BY b.starts_at DESC`;
    const tz = p.timezone || "Asia/Almaty";
    const H = {
      ru: ["Дата", "День недели", "Начало", "Конец", "Минут", "Клиент", "Телефон", "Услуга", "Статус", "Канал", "Создана"],
      en: ["Date", "Weekday", "Start", "End", "Minutes", "Client", "Phone", "Service", "Status", "Channel", "Created"],
      kk: ["Күні", "Апта күні", "Басталуы", "Аяқталуы", "Минут", "Клиент", "Телефон", "Қызмет", "Күйі", "Арна", "Жасалды"],
    }[p.ui_language as "ru" | "en" | "kk"] ?? [];
    const STATUS = { ru: { confirmed: "Подтверждена", cancelled: "Отменена" }, en: { confirmed: "Confirmed", cancelled: "Cancelled" }, kk: { confirmed: "Расталған", cancelled: "Бас тартылған" } }[p.ui_language as "ru" | "en" | "kk"] ?? {};
    const lines = rows.map((r) => {
      const d = describeBooking(r, tz, p.ui_language);
      const sp = zonedParts(new Date(r.starts_at), tz);
      const cp = zonedParts(new Date(r.created_at), tz);
      return [{ serial: excelSerial(sp.year, sp.month, sp.day, 0, 0), dateOnly: true }, d.weekday, d.time, d.end, d.duration, r.customer_name ?? "", r.phone ?? "", r.service ?? "", (STATUS as Record<string, string>)[r.status] ?? r.status, channelLabel(r.channel, r.username), { serial: excelSerial(cp.year, cp.month, cp.day, cp.hour, cp.minute) }];
    });
    const loc = (["ru", "kk", "en"].includes(p.ui_language) ? p.ui_language : "en") as "ru" | "kk" | "en";
    const data = await buildXlsx({ sheet: { ru: "Записи", en: "Bookings", kk: "Жазылулар" }[loc], headers: H, widths: [14, 16, 10, 10, 9, 24, 18, 30, 16, 24, 20], rows: lines });
    return new Response(data as BodyInit, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="bookings.xlsx"` } });
  },
  "PATCH bookings/:id": async ({ req, p, params }) => {
    const data = await body(req, z.strictObject({ status: z.enum(["confirmed", "cancelled"]) }));
    await sql`UPDATE bookings SET status = ${data.status} WHERE id = ${params[0]} AND project_id = ${p.id}`;
    return { ok: true };
  },

  // ---------- test chat ----------
  "POST testchat": async ({ req, p }) => {
    const rl = await rateLimit(`testchat:${p.id}`, 30, 60);
    if (!rl.ok) throw new HttpError(429, "rate_limited");
    const { session, text } = await body(req, z.strictObject({ session: z.string().regex(/^[a-zA-Z0-9_-]{4,64}$/), text: z.string().trim().min(1).max(4000) }));
    return testChatSend(p, session, text);
  },
  "POST testchat/reset": async ({ req, p }) => {
    const { session } = await body(req, z.strictObject({ session: z.string().regex(/^[a-zA-Z0-9_-]{4,64}$/) }));
    await testChatReset(p, session);
    return { ok: true };
  },

  // ---------- channels ----------
  "POST channels/telegram": async ({ req, p }) => {
    const { token } = await body(req, z.strictObject({ token: z.string().trim().min(10).max(200) }));
    return connectTelegram(p.id, token);
  },
  "DELETE channels/telegram": async ({ p }) => {
    await disconnectTelegram(p.id);
    return { ok: true };
  },
  "GET channels/web": async ({ p }) => webChannelInfo(p.id),
  "POST channels/web": async ({ p }) => {
    await enableWebChannel(p.id);
    return webChannelInfo(p.id);
  },
  "PUT channels/web": async ({ req, p }) => {
    const config = await body(req, widgetConfigSchema);
    await saveWebConfig(p.id, config);
    return webChannelInfo(p.id);
  },
  "DELETE channels/web": async ({ p }) => {
    await disableWebChannel(p.id);
    return { ok: true };
  },
  "GET channels/email": async ({ p }) => emailInfo(p.id),
  "POST channels/email": async ({ req, p }) => connectEmail(p.id, await body(req, emailConnectSchema)),
  "POST channels/email/check": async ({ p }) => emailHealth(p.id),
  "DELETE channels/email": async ({ p }) => {
    await disconnectEmail(p.id);
    return { enabled: false };
  },
  "GET channels/whatsapp": async ({ p }) => whatsappInfo(p.id),
  "POST channels/whatsapp": async ({ req, p }) => connectWhatsapp(p.id, await body(req, whatsappConnectSchema)),
  "POST channels/whatsapp/check": async ({ p }) => whatsappHealth(p.id),
  "DELETE channels/whatsapp": async ({ p }) => {
    await disconnectWhatsapp(p.id);
    return { enabled: false };
  },
  "GET channels/whatsapp-qr": async ({ p }) => whatsappQrInfo(p.id),
  "POST channels/whatsapp-qr": async ({ p }) => startWhatsappQr(p.id),
  "DELETE channels/whatsapp-qr": async ({ p }) => {
    await disconnectWhatsappQr(p.id);
    return { enabled: false };
  },
  ...metaRoutes("messenger"),
  ...metaRoutes("instagram"),
  "GET channels/viber": async ({ p }) => viberInfo(p.id),
  "POST channels/viber": async ({ req, p }) => connectViber(p.id, (await body(req, viberConnectSchema)).token),
  "POST channels/viber/check": async ({ p }) => viberHealth(p.id),
  "DELETE channels/viber": async ({ p }) => {
    await disconnectViber(p.id);
    return { enabled: false };
  },
  "GET channels/health": async ({ p }) => {
    const chans = await sql`SELECT * FROM channels WHERE project_id = ${p.id} AND type = 'telegram'`;
    const out = [];
    for (const c of chans) out.push({ id: c.id, type: c.type, ...(await telegramHealth(c as never)) });
    return out;
  },

  // ---------- analytics & usage ----------
  "GET analytics": async ({ p, url }) => {
    const days = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(90)).default(30).parse(url.searchParams.get("days") ?? undefined);
    return projectAnalytics(p, days);
  },
  "GET usage": async ({ p }) => ({ today: await usageToday(p), history: await usageHistory(p, 30), byConversation: await usageByConversation(p, 7), has_own_api_key: !!p.own_api_key_enc }),
  "PUT api-key": async ({ req, p }) => {
    const { key } = await body(req, z.strictObject({ key: z.string().trim().regex(/^sk-[A-Za-z0-9_\-]{20,300}$/, "invalid key format") }));
    await sql`UPDATE projects SET own_api_key_enc = ${encrypt(key)} WHERE id = ${p.id}`;
    await audit(p.id, "owner", "api_key.set");
    return { ok: true };
  },
  "DELETE api-key": async ({ p }) => {
    await sql`UPDATE projects SET own_api_key_enc = NULL WHERE id = ${p.id}`;
    await audit(p.id, "owner", "api_key.removed");
    return { ok: true };
  },

  // ---------- notifications ----------
  "GET notifications": async ({ p }) => sql`SELECT id, kind, text, delivered, created_at FROM notifications WHERE project_id = ${p.id} ORDER BY created_at DESC LIMIT 100`,
  "DELETE notifications/destinations/:id": async ({ p, params }) => {
    await sql`DELETE FROM notification_destinations WHERE id = ${params[0]} AND project_id = ${p.id}`;
    return { ok: true };
  },

  // ---------- "what is the bot missing" ----------
  "GET unanswered": async ({ p }) =>
    sql`SELECT id, question, resolved, created_at, conversation_id FROM unanswered_questions WHERE project_id = ${p.id} ORDER BY resolved, created_at DESC LIMIT 300`,
  "PATCH unanswered/:id": async ({ req, p, params }) => {
    const { resolved } = await body(req, z.strictObject({ resolved: z.boolean() }));
    await sql`UPDATE unanswered_questions SET resolved = ${resolved} WHERE id = ${params[0]} AND project_id = ${p.id}`;
    return { ok: true };
  },

  // ---------- integrations: custom tools & webhooks ----------
  "GET integrations": async ({ p }) => ({
    tools: await sql`SELECT id, name, description, url, method, enabled, (secret IS NOT NULL) AS has_secret FROM custom_tools WHERE project_id = ${p.id} ORDER BY created_at`,
    webhooks: await sql`SELECT id, url, events, enabled, secret FROM webhooks WHERE project_id = ${p.id} ORDER BY created_at`,
    ical_url: p.calendar_feed_token ? `${env.appUrl}/api/ical/${p.calendar_feed_token}` : null,
    mcp_url: `${env.appUrl}/api/mcp`,
    api_base: `${env.appUrl}/api/v1`,
  }),
  "GET integrations/airtable": async ({ p }) => airtableInfo(p.id),
  "POST integrations/airtable": async ({ req, p }) =>
    connectAirtable(p.id, await body(req, z.strictObject({ baseId: z.string().trim().max(30), table: z.string().trim().min(1).max(100), token: z.string().trim().min(20).max(300).regex(/^\S+$/) }))),
  "POST integrations/airtable/check": async ({ p }) => checkAirtable(p.id),
  "POST integrations/airtable/resync": async ({ p }) => resyncAirtable(p.id),
  "DELETE integrations/airtable": async ({ p }) => {
    await disconnectAirtable(p.id);
    return { enabled: false };
  },
  "GET integrations/google-sheets": async ({ p }) => sheetsInfo(p.id),
  "POST integrations/google-sheets": async ({ p }) => startSheets(p.id),
  "POST integrations/google-sheets/connect": async ({ req, p }) => connectSheets(p.id, (await body(req, z.strictObject({ url: z.string().trim().max(500) }))).url),
  "POST integrations/google-sheets/check": async ({ p }) => checkSheets(p.id),
  "POST integrations/google-sheets/resync": async ({ p }) => resyncSheets(p.id),
  "DELETE integrations/google-sheets": async ({ p }) => {
    await disconnectSheets(p.id);
    return { enabled: false };
  },
  "GET integrations/bitrix24": async ({ p }) => bitrixInfo(p.id),
  "POST integrations/bitrix24/connect": async ({ req, p }) => {
    const b = await body(req, z.strictObject({ webhook: z.string().trim().max(300), entity: z.enum(["lead", "deal"]).default("lead") }));
    return connectBitrix(p.id, b.webhook, b.entity);
  },
  "PUT integrations/bitrix24": async ({ req, p }) => {
    const s = z.string().max(100).nullable().optional();
    const b = await body(req, z.strictObject({ entity: z.enum(["lead", "deal"]), pipeline_id: z.string().max(20), status_map: z.strictObject({ new: s, in_progress: s, won: s, lost: s }) }));
    return saveBitrixSettings(p.id, b);
  },
  "POST integrations/bitrix24/check": async ({ p }) => checkBitrix(p.id),
  "POST integrations/bitrix24/resync": async ({ p }) => resyncBitrix(p.id),
  "DELETE integrations/bitrix24": async ({ p }) => {
    await disconnectBitrix(p.id);
    return { enabled: false };
  },
  "GET integrations/amocrm": async ({ p }) => amoInfo(p.id),
  "POST integrations/amocrm/connect": async ({ req, p }) => {
    const b = await body(req, z.strictObject({ url: z.string().trim().max(200), token: z.string().trim().max(4000) }));
    return connectAmo(p.id, b.url, b.token);
  },
  "PUT integrations/amocrm": async ({ req, p }) => {
    const nullable = z.number().int().positive().nullable().optional();
    const b = await body(req, z.strictObject({ pipeline_id: z.number().int().positive(), status_map: z.strictObject({ new: nullable, in_progress: nullable, won: nullable, lost: nullable }) }));
    return saveAmoSettings(p.id, b);
  },
  "POST integrations/amocrm/check": async ({ p }) => checkAmo(p.id),
  "POST integrations/amocrm/resync": async ({ p }) => resyncAmo(p.id),
  "DELETE integrations/amocrm": async ({ p }) => {
    await disconnectAmo(p.id);
    return { enabled: false };
  },
  "POST integrations/tools": async ({ req, p }) => {
    const t = await body(req, z.strictObject({ name: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/), description: z.string().trim().min(5).max(500), url: z.string().url().max(1000), method: z.enum(["GET", "POST"]), secret: z.string().max(200).optional() }));
    try {
      await assertPublicUrl(t.url);
    } catch {
      throw new HttpError(400, "url_not_allowed");
    }
    await sql`INSERT INTO custom_tools (project_id, name, description, url, method, secret) VALUES (${p.id}, ${t.name}, ${t.description}, ${t.url}, ${t.method}, ${t.secret || null})
      ON CONFLICT (project_id, name) DO UPDATE SET description = EXCLUDED.description, url = EXCLUDED.url, method = EXCLUDED.method, secret = EXCLUDED.secret`;
    return { ok: true };
  },
  "DELETE integrations/tools/:id": async ({ p, params }) => {
    await sql`DELETE FROM custom_tools WHERE id = ${params[0]} AND project_id = ${p.id}`;
    return { ok: true };
  },
  "POST integrations/webhooks": async ({ req, p }) => {
    const w = await body(req, z.strictObject({ url: z.string().url().max(1000), events: z.array(z.enum(["lead.created", "booking.created", "handoff.requested"])).min(1) }));
    try {
      await assertPublicUrl(w.url);
    } catch {
      throw new HttpError(400, "url_not_allowed");
    }
    const [h] = await sql`INSERT INTO webhooks (project_id, url, secret, events) VALUES (${p.id}, ${w.url}, ${randomSecret(24)}, ${w.events}) RETURNING id, secret`;
    return h;
  },
  "DELETE integrations/webhooks/:id": async ({ p, params }) => {
    await sql`DELETE FROM webhooks WHERE id = ${params[0]} AND project_id = ${p.id}`;
    return { ok: true };
  },
};

/** "METHOD pattern" keys of every admin route (used by the OpenAPI drift test). */
export const ADMIN_ROUTE_KEYS: string[] = Object.keys(routes);

/** Match "METHOD a/b/:id" patterns against the path segments. */
function resolveRoute(method: string, segments: string[]): { handler: Handler; params: string[] } | null {
  for (const [key, handler] of Object.entries(routes)) {
    const [m, pattern] = key.split(" ");
    if (m !== method) continue;
    const parts = pattern.split("/");
    if (parts.length !== segments.length) continue;
    const params: string[] = [];
    let ok = true;
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].startsWith(":")) {
        if (!/^[0-9a-f-]{36}$/.test(segments[i])) {
          ok = false;
          break;
        }
        params.push(segments[i]);
      } else if (parts[i] !== segments[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { handler, params };
  }
  return null;
}

export async function dispatchAdmin(req: Request, p: Project, segments: string[]) {
  const route = resolveRoute(req.method, segments);
  if (!route) throw new HttpError(404, "not_found");
  const result = await route.handler({ req, p, params: route.params, url: new URL(req.url) });
  if (result instanceof Response) return result;
  return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
}
