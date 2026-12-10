import { sql } from "../db";
import type { Project } from "../projects";
import { ingest } from "./pipeline";
import { generateAndSend } from "./reply";

/** The dashboard test chat: the owner plays a customer; replies are synchronous and carry a full trace. */
export async function testChatSend(p: Project, sessionId: string, text: string) {
  const [ch] = await sql`SELECT id FROM channels WHERE project_id = ${p.id} AND type = 'test' LIMIT 1`;
  const r = await ingest(
    { projectId: p.id, channelId: ch?.id ?? null, channel: "test", customerExternalId: `test:${sessionId}`, customerName: "Test customer", type: "text", content: text, timestamp: new Date() },
    { isTest: true, noQueue: true },
  );
  if (r.status === "rate_limited") return { status: "rate_limited" as const };
  if (r.status === "human_mode") return { status: "human_mode" as const, conversationId: r.conversationId };
  const reply = await generateAndSend(r.conversationId!, { noPacing: true });
  return { ...reply, conversationId: r.conversationId };
}

export async function testChatReset(p: Project, sessionId: string) {
  await sql`DELETE FROM customers WHERE project_id = ${p.id} AND channel = 'test' AND external_id = ${`test:${sessionId}`}`;
}
