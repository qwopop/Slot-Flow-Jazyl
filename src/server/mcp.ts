import { ZodError } from "zod";
import { randomCode, safeEqual } from "./crypto";
import { sql } from "./db";
import { HttpError } from "./http";
import { notifyOwner } from "./engine/notify";
import { dispatchAdmin } from "./admin-api";
import { audit, type Project } from "./projects";
import { rateLimit } from "./ratelimit";

/**
 * Minimal MCP server (JSON-RPC 2.0 over streamable HTTP, JSON responses only).
 * Safety rules: no tool deletes anything; messages to customers need a one-time
 * confirmation code that is sent to the owner's notification chat.
 */

const MCP_PROTOCOL = "2025-06-18";

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
}

const obj = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });

/** Paging for the list tools: `limit` (1-100) and `offset`, with the totals a client needs to know whether to ask again. */
const paging = (defaultLimit: number) => ({
  limit: { type: "integer", minimum: 1, maximum: 100, default: defaultLimit, description: "How many items to return" },
  offset: { type: "integer", minimum: 0, default: 0, description: "How many items to skip (use next_offset from the previous page)" },
});

// Behaviour hints (MCP tool annotations) let a client decide what needs the user's approval. Every tool states all four.
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const UPDATE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const MCP_TOOLS: Tool[] = [
  { name: "get_stats", title: "Bot statistics", description: "Totals for the bot over the last N days: messages, bot replies, night messages, leads, bookings, handoffs, follow-ups, median response time.", inputSchema: obj({ days: { type: "integer", minimum: 1, maximum: 90, default: 7 } }), annotations: READ },
  { name: "get_usage", title: "Today's AI usage", description: "Today's AI-reply usage and the daily free limit.", inputSchema: obj(), annotations: READ },
  { name: "list_conversations", title: "List conversations", description: "Recent conversations. filter: all | human (needs a human) | leads | unread. Paged: see total, has_more and next_offset.", inputSchema: obj({ filter: { type: "string", enum: ["all", "human", "leads", "unread"] }, query: { type: "string", description: "Search by name or phone" }, ...paging(50) }), annotations: READ },
  { name: "get_conversation", title: "Get a conversation", description: "Messages, leads and bookings of one conversation.", inputSchema: obj({ conversation_id: { type: "string" } }, ["conversation_id"]), annotations: READ },
  { name: "list_leads", title: "List leads", description: "Leads (name, phone, request, status), newest first. Paged: see total, has_more and next_offset.", inputSchema: obj({ status: { type: "string", enum: ["new", "in_progress", "won", "lost"] }, ...paging(100) }), annotations: READ },
  { name: "list_unanswered", title: "List unanswered questions", description: "Customer questions the bot could not answer from the business data. Paged: see total, has_more and next_offset.", inputSchema: obj(paging(100)), annotations: READ },
  { name: "get_settings", title: "Get bot settings", description: "Bot instruction (prompt), business facts, price list and FAQ.", inputSchema: obj(), annotations: READ },
  { name: "update_prompt", title: "Replace the bot instruction", description: "Replace the bot instruction. Read it with get_settings first and keep what the owner wrote.", inputSchema: obj({ prompt: { type: "string", maxLength: 100000 } }, ["prompt"]), annotations: { ...UPDATE, destructiveHint: true } },
  { name: "upsert_prices", title: "Add or change prices", description: "Add price-list items or change prices of existing items (matched by name, case-insensitive). Never removes items.", inputSchema: obj({ items: { type: "array", maxItems: 100, items: obj({ name: { type: "string" }, price: { type: "string" } }, ["name", "price"]) } }, ["items"]), annotations: UPDATE },
  { name: "update_lead_status", title: "Set a lead's status", description: "Set a lead's status.", inputSchema: obj({ lead_id: { type: "string" }, status: { type: "string", enum: ["new", "in_progress", "won", "lost"] } }, ["lead_id", "status"]), annotations: UPDATE },
  { name: "send_message", title: "Message a customer", description: "Send a message to a customer as the owner. First call without confirmation_code: a code is sent to the owner's Telegram; ask the owner for it, then call again with the same text and the code. Sending switches the chat to human mode.", inputSchema: obj({ conversation_id: { type: "string" }, text: { type: "string", maxLength: 4000 }, confirmation_code: { type: "string" } }, ["conversation_id", "text"]), annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true } },
];

type Json = Record<string, unknown>;

/** Call an admin-API route internally with this project. */
async function admin(p: Project, method: string, path: string, body?: unknown) {
  const req = new Request(`http://internal/api/admin/${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await dispatchAdmin(req, p, path.split("?")[0].split("/"));
  return res.json();
}

/** One page of a list: `limit` and `offset` from the arguments, plus what the client needs to ask for the next one. */
function page(rows: unknown[], a: Json, defaultLimit: number) {
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(a.limit)) || defaultLimit));
  const offset = Math.max(0, Math.trunc(Number(a.offset)) || 0);
  const items = rows.slice(offset, offset + limit);
  const end = offset + items.length;
  return { total: rows.length, count: items.length, offset, has_more: end < rows.length, next_offset: end < rows.length ? end : null, items };
}

const uuid = /^[0-9a-f-]{36}$/;
function str(v: unknown, name: string, max = 100000): string {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new HttpError(400, "invalid_input", `${name} is required`);
  return v;
}
function id(v: unknown, name: string): string {
  const s = str(v, name, 64);
  if (!uuid.test(s)) throw new HttpError(400, "invalid_input", `${name} must be an id`);
  return s;
}

async function sendMessage(p: Project, a: Json) {
  const conversationId = id(a.conversation_id, "conversation_id");
  const text = str(a.text, "text", 4000).trim();
  const [c] = await sql`SELECT id FROM conversations WHERE id = ${conversationId} AND project_id = ${p.id}`;
  if (!c) throw new HttpError(404, "not_found", "conversation not found");
  const code = typeof a.confirmation_code === "string" ? a.confirmation_code.trim().toUpperCase() : "";
  if (!code) {
    const rl = await rateLimit(`mcp-confirm:${p.id}`, 10, 3600);
    if (!rl.ok) throw new HttpError(429, "rate_limited");
    const newCode = randomCode(6);
    await sql`INSERT INTO pending_confirmations (project_id, code, action, expires_at)
      VALUES (${p.id}, ${newCode}, ${sql.json({ type: "send_message", conversation_id: conversationId, text })}::jsonb, now() + interval '15 minutes')`;
    await notifyOwner(p.id, "confirm", { project: p.name, text, code: newCode });
    return { status: "confirmation_required", message: "A confirmation code was sent to the owner's notification chat (and the dashboard Notifications tab). Ask the owner for the code and call send_message again with the same text and confirmation_code. The code expires in 15 minutes." };
  }
  const rows = await sql`SELECT id, code, action FROM pending_confirmations
    WHERE project_id = ${p.id} AND NOT used AND expires_at > now() AND action->>'type' = 'send_message'
      AND action->>'conversation_id' = ${conversationId} ORDER BY created_at DESC LIMIT 5`;
  const match = rows.find((r) => safeEqual(String(r.code), code) && (r.action as Json).text === text);
  if (!match) {
    await audit(p.id, "mcp", "send_message.code_rejected", { conversationId });
    throw new HttpError(403, "confirmation_failed", "The confirmation code is wrong, expired, or the text differs from the confirmed one.");
  }
  const [used] = await sql`UPDATE pending_confirmations SET used = true WHERE id = ${match.id} AND NOT used RETURNING id`;
  if (!used) throw new HttpError(403, "confirmation_failed", "The code was already used.");
  const r = await admin(p, "POST", `conversations/${conversationId}/send`, { text });
  await audit(p.id, "mcp", "send_message.sent", { conversationId });
  return { status: "sent", ...r };
}

async function callTool(p: Project, name: string, a: Json): Promise<unknown> {
  switch (name) {
    case "get_stats": {
      const days = Math.min(90, Math.max(1, Number(a.days) || 7));
      const r = await admin(p, "GET", `analytics?days=${days}`);
      return { days, totals: r.totals };
    }
    case "get_usage":
      return (await admin(p, "GET", "usage")).today;
    case "list_conversations": {
      const qs = new URLSearchParams({ filter: String(a.filter || "all"), q: String(a.query || "") });
      const rows = (await admin(p, "GET", `conversations?${qs}`)) as Json[];
      return page(rows.map((r) => ({ id: r.id, name: r.name || r.username, phone: r.phone, channel: r.channel, needs_human: r.needs_human, has_lead: r.has_lead, last_message_at: r.last_message_at, last_text: r.last_text })), a, 50);
    }
    case "get_conversation": {
      const r = await admin(p, "GET", `conversations/${id(a.conversation_id, "conversation_id")}`);
      if (r.error) return r;
      return { conversation: { id: r.conversation.id, name: r.conversation.name, phone: r.conversation.phone, mode: r.conversation.mode }, messages: (r.messages as Json[]).slice(-100).map((m) => ({ from: m.direction === "in" ? "customer" : m.sender, text: m.content, at: m.created_at })), leads: r.leads, bookings: r.bookings };
    }
    case "list_leads": {
      const rows = (await admin(p, "GET", "leads")) as Json[];
      return page(rows.filter((l) => !l.is_test && (!a.status || l.status === a.status)).map((l) => ({ id: l.id, name: l.name, phone: l.phone, request: l.request, status: l.status, created_at: l.created_at, conversation_id: l.conversation_id })), a, 100);
    }
    case "list_unanswered":
      return page(((await admin(p, "GET", "unanswered")) as Json[]).filter((r) => !r.resolved), a, 100);
    case "get_settings": {
      const [info, prices, faq] = await Promise.all([admin(p, "GET", "project"), admin(p, "GET", "prices"), admin(p, "GET", "faq")]);
      return { name: info.project.name, prompt: info.project.prompt, business_info: info.project.business_info, working_hours: info.project.working_hours, prices, faq };
    }
    case "update_prompt": {
      const prompt = str(a.prompt, "prompt", 100000);
      await admin(p, "PATCH", "project", { prompt });
      await audit(p.id, "mcp", "prompt.updated");
      return { ok: true };
    }
    case "upsert_prices": {
      if (!Array.isArray(a.items) || !a.items.length || a.items.length > 100) throw new HttpError(400, "invalid_input", "items is required");
      const current = (await admin(p, "GET", "prices")) as { name: string; price: string; duration_minutes: number | null; description: string; category: string }[];
      const list = current.map((c) => ({ name: c.name, price: c.price, duration_minutes: c.duration_minutes, description: c.description || "", category: c.category || "" }));
      let added = 0, updated = 0;
      for (const it of a.items as Json[]) {
        const nm = str(it.name, "name", 300).trim();
        const price = String(it.price ?? "").slice(0, 100);
        const ex = list.find((c) => c.name.toLowerCase() === nm.toLowerCase());
        if (ex) { ex.price = price; updated++; } else { list.push({ name: nm, price, duration_minutes: null, description: "", category: "" }); added++; }
      }
      await admin(p, "PUT", "prices", list);
      await audit(p.id, "mcp", "prices.upserted", { added, updated });
      return { ok: true, added, updated };
    }
    case "update_lead_status": {
      await admin(p, "PATCH", `leads/${id(a.lead_id, "lead_id")}`, { status: a.status });
      return { ok: true };
    }
    case "send_message":
      return sendMessage(p, a);
    default:
      throw new HttpError(404, "unknown_tool", `Unknown tool: ${name}`);
  }
}

interface RpcRequest { jsonrpc?: string; id?: string | number | null; method?: string; params?: Json }

/** Handle one JSON-RPC message. Returns null for notifications. */
export async function handleRpc(p: Project, msg: RpcRequest): Promise<Json | null> {
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return fail(-32600, "Invalid request");
  const isNotification = msg.id === undefined;
  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : MCP_PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "slotflow", version: "1.0.0" },
        instructions: `You manage the SlotFlow AI sales bot "${p.name}". You cannot delete anything. Sending a message to a customer needs a confirmation code from the owner.`,
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: MCP_TOOLS });
    case "tools/call": {
      const name = String(msg.params?.name || "");
      const args = (msg.params?.arguments as Json) || {};
      if (!MCP_TOOLS.some((t) => t.name === name)) return fail(-32602, `Unknown tool: ${name}`);
      try {
        const result = await callTool(p, name, args);
        return reply({ content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result as Json });
      } catch (e) {
        const text = e instanceof HttpError ? `${e.code}: ${e.message}` : e instanceof ZodError ? `invalid_input: ${e.issues.map((i) => i.message).join("; ")}` : "internal error";
        return reply({ content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      if (isNotification) return null;
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}
