import { sql } from "../db";
import { withLogContext } from "../logger";
import { withSpan } from "../telemetry";
import { env } from "../env";
import { detectLanguage } from "../lang";
import { enqueueDebounced } from "../queue";
import { rateLimit } from "../ratelimit";
import type { InboundMessage } from "../channels/types";
import { cancelFollowups } from "./followups";

const OPT_OUT_RE = /^(stop|unsubscribe|стоп|отписаться|не пишите|больше не пишите|жазбаңыз|тоқтат)\b/i;

export interface IngestResult {
  status: "queued" | "duplicate" | "human_mode" | "rate_limited" | "ignored";
  conversationId?: string;
  messageId?: string;
}

/**
 * Step 1-3 and 5 of the inbound pipeline: store the normalized message, find/create
 * customer + conversation, respect human mode, and enqueue a debounced reply job.
 */
export function ingest(msg: InboundMessage, opts: { debounceSeconds?: number; isTest?: boolean; noQueue?: boolean } = {}): Promise<IngestResult> {
  return withLogContext({ project_id: msg.projectId }, () =>
    withSpan("ingest message", () => ingestMessage(msg, opts), { attributes: { "slotflow.project_id": msg.projectId, "slotflow.channel": msg.channel } }),
  );
}

async function ingestMessage(msg: InboundMessage, opts: { debounceSeconds?: number; isTest?: boolean; noQueue?: boolean }): Promise<IngestResult> {
  const rl = await rateLimit(`inbound:${msg.projectId}`, 120, 60);
  if (!rl.ok) return { status: "rate_limited" };
  const rlCustomer = await rateLimit(`inbound:${msg.projectId}:${msg.customerExternalId}`, 20, 60);
  if (!rlCustomer.ok) return { status: "rate_limited" };

  // PostgreSQL text cannot hold NUL; a customer (or a mail) containing one must not make the whole delivery fail (#20).
  const noNul = (v: string | undefined | null) => (typeof v === "string" ? v.replace(/\u0000/g, "") : v);
  msg = { ...msg, customerExternalId: noNul(msg.customerExternalId)!, customerName: noNul(msg.customerName) ?? undefined, customerUsername: noNul(msg.customerUsername) ?? undefined, phone: noNul(msg.phone) ?? undefined, mediaRef: noNul(msg.mediaRef) ?? undefined };
  const content = noNul((msg.content || "").slice(0, 8000))!;
  const lang = content && msg.type === "text" ? detectLanguage(content) : null;

  const [customer] = await sql`
    INSERT INTO customers (project_id, channel, external_id, name, username, phone, language)
    VALUES (${msg.projectId}, ${msg.channel}, ${msg.customerExternalId}, ${msg.customerName ?? null}, ${msg.customerUsername ?? null}, ${msg.phone ?? null}, ${lang})
    ON CONFLICT (project_id, channel, external_id) DO UPDATE SET
      name = COALESCE(customers.name, EXCLUDED.name),
      username = COALESCE(EXCLUDED.username, customers.username),
      phone = COALESCE(EXCLUDED.phone, customers.phone),
      language = COALESCE(EXCLUDED.language, customers.language)
    RETURNING id`;

  const [conv] = await sql`
    INSERT INTO conversations (project_id, customer_id, channel_id, channel, is_test, language)
    VALUES (${msg.projectId}, ${customer.id}, ${msg.channelId}, ${msg.channel}, ${!!opts.isTest}, ${lang})
    ON CONFLICT (project_id, customer_id) DO UPDATE SET channel_id = COALESCE(EXCLUDED.channel_id, conversations.channel_id)
    RETURNING id, mode`;

  const inserted = await sql`
    INSERT INTO messages (project_id, conversation_id, direction, sender, type, content, media_ref, media_mime, external_id, language, created_at)
    VALUES (${msg.projectId}, ${conv.id}, 'in', 'customer', ${msg.type}, ${content}, ${msg.mediaRef ?? null},
      ${msg.mediaMime ? `${msg.mediaMime}${msg.mediaName ? `;name=${msg.mediaName}` : ""}` : null}, ${msg.externalMessageId ?? null}, ${lang}, now())
    ON CONFLICT (conversation_id, external_id) WHERE external_id IS NOT NULL DO NOTHING
    RETURNING id`;
  if (!inserted.length) return { status: "duplicate", conversationId: conv.id };

  const optOut = OPT_OUT_RE.test(content.trim());
  await sql`UPDATE conversations SET last_message_at = now(), last_customer_message_at = now(), unread_count = unread_count + 1,
    language = COALESCE(${lang}, language), opted_out = opted_out OR ${optOut} WHERE id = ${conv.id}`;
  await sql`UPDATE projects SET last_activity_at = now() WHERE id = ${msg.projectId}`;
  // The customer answered: pending reminders are no longer needed.
  await cancelFollowups(conv.id);

  if (conv.mode === "human") return { status: "human_mode", conversationId: conv.id, messageId: inserted[0].id };

  if (opts.noQueue) return { status: "queued", conversationId: conv.id, messageId: inserted[0].id };
  const delay = (opts.debounceSeconds ?? env.debounceSeconds) * 1000;
  await enqueueDebounced("reply", { conversationId: conv.id }, `reply:${conv.id}`, new Date(Date.now() + delay));
  return { status: "queued", conversationId: conv.id, messageId: inserted[0].id };
}
