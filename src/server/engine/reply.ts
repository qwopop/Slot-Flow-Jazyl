import { adapterFor, getChannel } from "../channels";
import { recordFirstReply } from "./funnel";
import type { ChannelRow } from "../channels/types";
import { sql } from "../db";
import { env } from "../env";
import { detectLanguage, LANGUAGE_NAMES, type ReplyLanguage } from "../lang";
import { extractFromFile } from "../knowledge/extract";
import { chatWithFallback, describeImageWithFallback, getProvider } from "../llm";
import { estimateCost, modelInfo } from "../llm/models";
import type { ChatMessage, ToolCall } from "../llm/types";
import { log } from "../logger";
import { getProject, ownApiKey, type Project } from "../projects";
import { buildContext } from "./context";
import { scheduleFollowups } from "./followups";
import { runTool, toolDefinitions, type CustomTool } from "./tools";
import { blockReason, recordTokens, refundReply, reserveReply } from "./usage";

export interface ReplyResult {
  status: "sent" | "nothing_to_answer" | "human_mode" | "blocked" | "quota" | "locked" | "empty";
  reason?: string;
  text?: string;
  messageId?: string;
  trace?: unknown;
}

export interface GenerateOptions {
  mode?: "reply" | "followup";
  hint?: string;
  /** Skip natural pacing (test chat). */
  noPacing?: boolean;
  /** For tests: deterministic clock and sleep. */
  sleep?: (ms: number) => Promise<void>;
}

const MAX_TOOL_ROUNDS = 5;

async function acquireLock(conversationId: string) {
  const r = await sql`UPDATE conversations SET reply_lock_until = now() + interval '3 minutes'
    WHERE id = ${conversationId} AND (reply_lock_until IS NULL OR reply_lock_until < now()) RETURNING id`;
  return r.length > 0;
}
async function releaseLock(conversationId: string) {
  await sql`UPDATE conversations SET reply_lock_until = NULL WHERE id = ${conversationId}`;
}

/** Step 4: convert voice / image / file into text the model can use (done once, stored on the message). */
async function preprocessMedia(p: Project, channel: ChannelRow | null, msgs: { id: string; type: string; content: string; media_ref: string | null; media_mime: string | null }[], language: string) {
  const provider = getProvider(ownApiKey(p));
  const out: { images: string[] } = { images: [] };
  for (const m of msgs) {
    if (!m.media_ref || !channel || m.type === "text" || m.type === "contact") continue;
    try {
      const adapter = adapterFor(channel.type);
      if (m.type === "voice" && !m.content.startsWith("🎤")) {
        const { buf, filename } = await adapter.downloadMedia(channel, m.media_ref);
        const text = await provider.transcribe(buf, (m.media_mime || "audio/ogg").split(";")[0], filename.endsWith(".oga") ? filename.replace(/\.oga$/, ".ogg") : filename);
        const content = `🎤 ${text || "(voice message could not be transcribed)"}`;
        await sql`UPDATE messages SET content = ${content}, language = ${text ? detectLanguage(text) : null} WHERE id = ${m.id}`;
        m.content = content;
      } else if (m.type === "image" && !m.content.includes("[image:")) {
        const { buf } = await adapter.downloadMedia(channel, m.media_ref);
        const dataUrl = `data:image/jpeg;base64,${buf.toString("base64")}`;
        if (modelInfo(p.model).vision) out.images.push(dataUrl);
        const desc = await describeImageWithFallback(dataUrl, p.model, language, ownApiKey(p));
        const content = `${m.content ? m.content + "\n" : ""}[image: ${desc}]`;
        await sql`UPDATE messages SET content = ${content} WHERE id = ${m.id}`;
        m.content = content;
      } else if (m.type === "file" && !m.content.includes("[file content:")) {
        const { buf, filename } = await adapter.downloadMedia(channel, m.media_ref);
        const mime = (m.media_mime || "").split(";")[0];
        const name = (m.media_mime || "").match(/name=(.+)$/)?.[1] || filename;
        let text = "";
        try {
          text = (await extractFromFile(name, mime, buf)).slice(0, 4000);
        } catch {
          text = "(unsupported file type)";
        }
        const content = `${m.content ? m.content + "\n" : ""}[file content: ${name}]\n${text}`;
        await sql`UPDATE messages SET content = ${content} WHERE id = ${m.id}`;
        m.content = content;
      }
    } catch (e) {
      log.warn("media preprocessing failed", { messageId: m.id, error: (e as Error).message });
    }
  }
  return out;
}

function pacingDelayMs(firstUnansweredAt: Date, textLength: number): number {
  // Total time from the customer's message to the reply: roughly 10-40 s, longer for longer answers.
  const target = Math.min(40000, 10000 + Math.min(textLength, 600) * 35 + Math.random() * 6000);
  return Math.max(0, target - (Date.now() - firstUnansweredAt.getTime()));
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Steps 4-9 of the pipeline for one conversation: build context, call the model with tools,
 * pace the reply, send it, store it with token usage, and schedule follow-ups.
 */
export async function generateAndSend(conversationId: string, opts: GenerateOptions = {}): Promise<ReplyResult> {
  const mode = opts.mode ?? "reply";
  const [conv] = await sql`SELECT * FROM conversations WHERE id = ${conversationId}`;
  if (!conv) return { status: "nothing_to_answer" };
  if (conv.mode === "human") return { status: "human_mode" };
  const p = await getProject(conv.project_id);
  if (!p) return { status: "nothing_to_answer" };

  if (!(await acquireLock(conversationId))) return { status: "locked" };
  let reserved = false;
  try {
    const pending =
      mode === "reply"
        ? await sql`SELECT id, type, content, media_ref, media_mime, created_at FROM messages
            WHERE conversation_id = ${conversationId} AND direction = 'in'
              AND created_at > COALESCE((SELECT last_answered_in_at FROM conversations WHERE id = ${conversationId}), '-infinity'::timestamptz)
            ORDER BY created_at`
        : [];
    if (mode === "reply" && !pending.length) return { status: "nothing_to_answer" };

    const blocked = blockReason(p);
    if (blocked) return { status: "blocked", reason: blocked };
    if (!(await reserveReply(p))) return { status: "quota" };
    reserved = true;

    const channel = conv.channel_id ? await getChannel(conv.channel_id) : null;
    const lastText = pending.map((m) => m.content).filter(Boolean).join("\n");
    const fallbackLang = ((conv.language as ReplyLanguage) || (p.default_reply_language !== "auto" ? p.default_reply_language : p.ui_language)) as ReplyLanguage;
    const language = lastText ? detectLanguage(lastText, fallbackLang) : fallbackLang;
    const media = await preprocessMedia(p, channel, pending as never, LANGUAGE_NAMES[language]);
    const query = pending.map((m) => m.content).join("\n") || "";

    let extraSystem: string | undefined;
    if (mode === "followup") {
      const [lastIn] = await sql`SELECT content FROM messages WHERE conversation_id = ${conversationId} AND direction = 'in' ORDER BY created_at DESC LIMIT 1`;
      extraSystem = `MODE: followup\nLast topic: ${(opts.hint || lastIn?.content || "").replace(/\n/g, " ").slice(0, 200)}\n# FOLLOW-UP TASK\nThe customer went silent. Write ONE short, friendly, contextual reminder that continues this exact conversation (not a template, no pressure). Offer the next step (booking or answering questions). Do not repeat previous messages. If the customer clearly declined, write nothing.`;
    }

    const ctx = await buildContext(p, conversationId, { mode, language, query: mode === "followup" ? opts.hint || "" : query, extraSystem });
    if (media.images.length) {
      for (let i = ctx.messages.length - 1; i >= 0; i--) {
        const m = ctx.messages[i];
        if (m.role === "user") {
          m.images = media.images.slice(0, 3);
          break;
        }
      }
    }

    const custom = (await sql`SELECT * FROM custom_tools WHERE project_id = ${p.id} AND enabled`) as unknown as CustomTool[];
    const tools = mode === "followup" ? [] : toolDefinitions(p, custom);
    const key = ownApiKey(p);
    let model = p.model;
    let providerName = "";

    const messages: ChatMessage[] = [...ctx.messages];
    const toolTrace: { name: string; arguments: Record<string, unknown>; result: unknown }[] = [];
    let tokensIn = 0;
    let tokensOut = 0;
    let finalText = "";
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const r = await chatWithFallback({ model, messages, tools: round < MAX_TOOL_ROUNDS ? tools : [] }, key);
      if (r.model !== model) log.warn("llm_fallback_model_used", { wanted: model, used: r.model });
      model = r.model;
      providerName = modelInfo(model).provider;
      tokensIn += r.usage.tokensIn;
      tokensOut += r.usage.tokensOut;
      if (!r.toolCalls.length) {
        finalText = r.content.trim();
        break;
      }
      messages.push({ role: "assistant", content: r.content, tool_calls: r.toolCalls });
      for (const call of r.toolCalls as ToolCall[]) {
        let result: unknown;
        try {
          result = await runTool({ project: p, conversationId, customerId: conv.customer_id, isTest: conv.is_test }, call.name, call.arguments, custom);
        } catch (e) {
          result = { error: (e as Error).message };
        }
        toolTrace.push({ name: call.name, arguments: call.arguments, result });
        messages.push({ role: "tool", tool_call_id: call.id, name: call.name, content: JSON.stringify(result).slice(0, 6000) });
      }
    }

    const cost = estimateCost(model, tokensIn, tokensOut);
    await recordTokens(p, tokensIn, tokensOut, cost);
    // Microsecond-exact timestamp of the newest message we answered (JS Dates only keep milliseconds).
    const lastPendingId: string | null = pending.length ? pending[pending.length - 1].id : null;
    const answeredUntil = sql`(SELECT COALESCE((SELECT created_at FROM messages WHERE id = ${lastPendingId}), last_answered_in_at))`;

    if (!finalText) {
      await sql`UPDATE conversations SET last_answered_in_at = ${answeredUntil} WHERE id = ${conversationId}`;
      return { status: "empty" };
    }

    // Step 8: natural pacing + typing indicator (never in the dashboard test chat).
    const isLocal = !channel || channel.type === "test" || channel.type === "demo" || channel.type === "web";
    if (env.pacing && !opts.noPacing && !isLocal && channel!.type !== "email" && mode === "reply" && pending.length) {
      const sleep = opts.sleep ?? defaultSleep;
      let wait = pacingDelayMs(new Date(pending[0].created_at), finalText.length);
      const adapter = adapterFor(channel!.type);
      while (wait > 0) {
        await adapter.sendTyping(channel!, (await customerExternalId(conv.customer_id))!);
        const step = Math.min(wait, 4500);
        await sleep(step);
        wait -= step;
      }
    }

    // Step 9: send and store.
    let externalId: string | undefined;
    if (channel && !isLocal) {
      externalId = await adapterFor(channel.type).sendText(channel, (await customerExternalId(conv.customer_id))!, finalText);
    }
    const trace = { ...ctx.trace, model, requestedModel: p.model, provider: providerName, toolCalls: toolTrace, tokensIn, tokensOut, costUsd: cost };
    const [saved] = await sql`
      INSERT INTO messages (project_id, conversation_id, direction, sender, type, content, external_id, language, is_followup, tokens_in, tokens_out, cost_usd, trace)
      VALUES (${p.id}, ${conversationId}, 'out', 'bot', 'text', ${finalText}, ${externalId ? `out:${externalId}` : null}, ${language},
        ${mode === "followup"}, ${tokensIn}, ${tokensOut}, ${cost}, ${sql.json(trace)}::jsonb)
      RETURNING id`;
    await sql`UPDATE conversations SET last_message_at = now(), last_bot_reply_at = now(), last_answered_in_at = ${answeredUntil}, language = ${language}
      WHERE id = ${conversationId}`;
    if (mode === "reply") await scheduleFollowups(p.id, conversationId, 0).catch(() => {});
    await recordFirstReply(p.id, mode, channel);
    reserved = false;
    return { status: "sent", text: finalText, messageId: saved.id, trace };
  } catch (e) {
    if (reserved) await refundReply(p).catch(() => {});
    throw e;
  } finally {
    await releaseLock(conversationId);
  }
}

async function customerExternalId(customerId: string): Promise<string | null> {
  const [c] = await sql`SELECT external_id FROM customers WHERE id = ${customerId}`;
  return c?.external_id ?? null;
}

/** Queue handler for "reply" jobs. A locked conversation is retried shortly. */
export async function processReplyJob(payload: { conversationId: string }) {
  const r = await generateAndSend(payload.conversationId);
  if (r.status === "locked") throw new Error("conversation_locked_retry");
  // A message may have arrived while we were generating: answer it too.
  if (r.status === "sent") {
    const [newer] = await sql`SELECT 1 FROM messages m JOIN conversations c ON c.id = m.conversation_id
      WHERE m.conversation_id = ${payload.conversationId} AND m.direction = 'in'
        AND m.created_at > COALESCE(c.last_answered_in_at, '-infinity'::timestamptz) LIMIT 1`;
    if (newer) {
      const { enqueueDebounced } = await import("../queue");
      await enqueueDebounced("reply", payload, `reply:${payload.conversationId}`, new Date(Date.now() + 1000));
    }
  }
  return r;
}
