import { hmacSha256 } from "../crypto";
import { sql } from "../db";
import { searchKnowledge } from "../knowledge";
import type { ToolDef } from "../llm/types";
import type { Project } from "../projects";
import { safeFetch } from "../safe-fetch";
import { channelLabel, createBooking, describeBooking, freeSlots } from "./booking";
import { cancelFollowups, scheduleCustomFollowup } from "./followups";
import { queueSheetSync } from "../integrations/google-sheets";
import { dashboardLink, emitEvent, notifyOwner } from "./notify";

export interface ToolContext {
  project: Project;
  conversationId: string;
  customerId: string;
  isTest: boolean;
}

export interface CustomTool {
  id: string;
  name: string;
  description: string;
  url: string;
  method: "GET" | "POST";
  secret: string | null;
}

export function toolDefinitions(p: Project, custom: CustomTool[]): ToolDef[] {
  const tools: ToolDef[] = [
    {
      name: "save_lead",
      description: "Create a lead card and notify the owner. Call when the customer shares a phone number or wants a callback/booking.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "Customer name if known" },
          phone: { type: "string", description: "Phone number as given" },
          request: { type: "string", description: "Short summary of what the customer wants" },
          extra: { type: "object", description: "Any other useful fields (service, preferred time, car model...)", additionalProperties: { type: "string" } },
        },
        required: ["phone", "request"],
      },
    },
    {
      name: "handoff_to_human",
      description: "Switch the conversation to a human manager and alert the owner. The bot then stays silent until the owner returns control.",
      parameters: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"] },
    },
    {
      name: "note_missing_info",
      description: "Record a customer question the bot could not answer from the provided data (helps the owner improve the bot).",
      parameters: { type: "object", properties: { question: { type: "string" } }, required: ["question"] },
    },
    {
      name: "lookup_knowledge",
      description: "Search the business knowledge base for facts.",
      parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    },
    {
      name: "schedule_followup",
      description: "Schedule a reminder message to this customer if they go silent (e.g. they said they will think about it).",
      parameters: {
        type: "object",
        properties: { delay_minutes: { type: "integer", minimum: 30, maximum: 20160 }, hint: { type: "string", description: "What the reminder should be about" } },
        required: ["delay_minutes"],
      },
    },
    {
      name: "cancel_followup",
      description: "Cancel scheduled reminders (customer booked, declined or asked not to be contacted).",
      parameters: { type: "object", properties: { reason: { type: "string" } } },
    },
  ];
  if (p.booking?.enabled) {
    tools.push(
      {
        name: "get_free_slots",
        description: "List free booking slots (local time of the business).",
        parameters: {
          type: "object",
          properties: {
            days: { type: "integer", minimum: 1, maximum: 14, description: "How many days ahead to look" },
            date_from: { type: "string", description: "Optional start date YYYY-MM-DD" },
            service: { type: "string" },
          },
        },
      },
      {
        name: "create_booking",
        description: "Book the customer into a free slot. Use the exact local time from get_free_slots.",
        parameters: {
          type: "object",
          properties: {
            starts_at_local: { type: "string", description: "Local date-time YYYY-MM-DDTHH:MM" },
            service: { type: "string" },
            customer_name: { type: "string" },
            phone: { type: "string" },
          },
          required: ["starts_at_local"],
        },
      },
    );
  }
  for (const t of custom) {
    tools.push({
      name: `custom_${t.name}`,
      description: t.description,
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "What to look up or do" }, details: { type: "object", additionalProperties: { type: "string" } } },
        required: ["query"],
      },
    });
  }
  return tools;
}

export async function handoff(ctx: ToolContext, reason: string) {
  const r = await sql`UPDATE conversations SET mode = 'human', needs_human = true, handoff_reason = ${reason.slice(0, 300)}
    WHERE id = ${ctx.conversationId} AND mode = 'ai' RETURNING id`;
  if (!r.length) return { ok: true, already: true };
  await cancelFollowups(ctx.conversationId);
  await notifyOwner(ctx.project.id, "handoff", { reason, link: dashboardLink(ctx.project.ui_language, ctx.conversationId) });
  await emitEvent(ctx.project.id, "handoff.requested", { conversation_id: ctx.conversationId, reason });
  return { ok: true };
}

export async function runTool(ctx: ToolContext, name: string, args: Record<string, unknown>, custom: CustomTool[]): Promise<unknown> {
  const p = ctx.project;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v));
  switch (name) {
    case "save_lead": {
      const phone = str(args.phone).slice(0, 40);
      const leadName = str(args.name).slice(0, 120);
      const request = str(args.request).slice(0, 1000);
      const extra = typeof args.extra === "object" && args.extra ? args.extra : {};
      // One open lead per conversation per day: update instead of duplicating.
      const existing = await sql`SELECT id FROM leads WHERE conversation_id = ${ctx.conversationId} AND created_at > now() - interval '1 day' ORDER BY created_at DESC LIMIT 1`;
      let leadId: string;
      if (existing.length) {
        leadId = existing[0].id;
        await sql`UPDATE leads SET phone = COALESCE(NULLIF(${phone}, ''), phone), name = COALESCE(NULLIF(${leadName}, ''), name),
          request = COALESCE(NULLIF(${request}, ''), request), fields = fields || ${sql.json(extra)}::jsonb, updated_at = now() WHERE id = ${leadId}`;
        await queueSheetSync(p.id, leadId);
      } else {
        const [l] = await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request, fields)
          VALUES (${p.id}, ${ctx.conversationId}, ${ctx.customerId}, ${leadName || null}, ${phone || null}, ${request || null}, ${sql.json(extra)}::jsonb) RETURNING id`;
        leadId = l.id;
        await notifyOwner(p.id, "lead", {
          name: (ctx.isTest ? "[test] " : "") + (leadName || ""),
          phone,
          request,
          link: dashboardLink(p.ui_language, ctx.conversationId),
        });
        await emitEvent(p.id, "lead.created", { lead_id: leadId, name: leadName, phone, request, fields: extra, conversation_id: ctx.conversationId });
        await queueSheetSync(p.id, leadId);
      }
      await sql`UPDATE customers SET phone = COALESCE(NULLIF(${phone}, ''), phone), name = COALESCE(NULLIF(${leadName}, ''), name) WHERE id = ${ctx.customerId}`;
      await sql`UPDATE conversations SET has_lead = true WHERE id = ${ctx.conversationId}`;
      return { ok: true, lead_id: leadId, name: leadName, phone };
    }
    case "handoff_to_human":
      return handoff(ctx, str(args.reason) || "requested");
    case "note_missing_info": {
      const q = str(args.question).slice(0, 500);
      if (q) await sql`INSERT INTO unanswered_questions (project_id, conversation_id, question) VALUES (${p.id}, ${ctx.conversationId}, ${q})`;
      if (p.handoff?.on_unknown) {
        await handoff(ctx, `unknown answer: ${q.slice(0, 120)}`);
        return { ok: true, handed_off: true, instruction: "Tell the customer a manager will clarify and reply soon." };
      }
      return { ok: true, instruction: "Tell the customer you will clarify with a manager." };
    }
    case "lookup_knowledge": {
      const r = await searchKnowledge(p.id, str(args.query), 4);
      return { results: r.map((x) => ({ title: x.title, text: x.content.slice(0, 1200) })) };
    }
    case "schedule_followup": {
      const delay = Math.max(30, Math.min(20160, Number(args.delay_minutes) || 1440));
      await scheduleCustomFollowup(ctx.conversationId, p.id, delay, str(args.hint));
      return { ok: true, delay_minutes: delay };
    }
    case "cancel_followup":
      await cancelFollowups(ctx.conversationId);
      return { ok: true };
    case "get_free_slots": {
      const from = typeof args.date_from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.date_from) ? new Date(args.date_from + "T00:00:00Z") : undefined;
      const slots = await freeSlots(p, { from: from && from > new Date() ? from : undefined, days: Number(args.days) || 3, limit: 12 });
      return { timezone: p.timezone, slots: slots.map((s) => ({ date: s.local.slice(0, 10), time_range: s.range, starts_at_local: s.local.replace(" ", "T"), label: s.label })) };
    }
    case "create_booking": {
      const [cust] = await sql`SELECT name, phone FROM customers WHERE id = ${ctx.customerId}`;
      const r = await createBooking(p, {
        startsLocal: str(args.starts_at_local),
        service: str(args.service) || undefined,
        customerName: str(args.customer_name) || cust?.name || undefined,
        phone: str(args.phone) || cust?.phone || undefined,
        conversationId: ctx.conversationId,
        customerId: ctx.customerId,
      });
      if (!r.ok) return r;
      await cancelFollowups(ctx.conversationId);
      const [who] = await sql`SELECT channel, username FROM customers WHERE id = ${ctx.customerId}`;
      const when = describeBooking(r.booking, p.timezone || "Asia/Almaty", p.ui_language);
      const channel = channelLabel(who?.channel, who?.username);
      await notifyOwner(p.id, "booking", {
        name: r.booking.customer_name ?? "",
        phone: r.booking.phone ?? "",
        service: r.booking.service ?? "",
        weekday: when.weekday,
        date: when.date,
        time: when.time,
        end: when.end,
        duration: when.duration,
        channel,
        link: dashboardLink(p.ui_language),
      });
      await emitEvent(p.id, "booking.created", {
        booking_id: r.booking.id,
        customer_name: r.booking.customer_name,
        phone: r.booking.phone,
        service: r.booking.service,
        starts_at: r.booking.starts_at,
        ends_at: r.booking.ends_at,
        date: when.isoDate,
        weekday: when.weekday,
        time: when.time,
        end_time: when.end,
        duration_minutes: when.duration,
        timezone: p.timezone,
        channel: who?.channel ?? null,
        username: who?.username ?? null,
      });
      return { ok: true, label: r.label };
    }
    default: {
      if (name.startsWith("custom_")) {
        const tool = custom.find((t) => `custom_${t.name}` === name);
        if (!tool) return { error: "unknown_tool" };
        return callCustomTool(tool, p.id, args);
      }
      return { error: "unknown_tool" };
    }
  }
}

async function callCustomTool(tool: CustomTool, projectId: string, args: Record<string, unknown>) {
  const body = JSON.stringify({ tool: tool.name, project_id: projectId, arguments: args });
  const headers: Record<string, string> = { "Content-Type": "application/json", "User-Agent": "SlotFlow-Tools/1.0" };
  if (tool.secret) headers["X-SlotFlow-Signature"] = `sha256=${hmacSha256(tool.secret, body)}`;
  try {
    let url = tool.url;
    if (tool.method === "GET") {
      const u = new URL(tool.url);
      u.searchParams.set("query", String(args.query ?? ""));
      url = u.toString();
    }
    const res = await safeFetch(url, tool.method === "GET" ? { headers } : { method: "POST", headers, body }, { maxBytes: 32 * 1024, timeoutMs: 8000 });
    const text = res.body.toString("utf8").slice(0, 4000);
    return { status: res.status, result: text };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
