import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { dispatchAdmin } from "@/server/admin-api";
import { setAdapterOverride } from "@/server/channels";
import type { ChannelAdapter } from "@/server/channels/types";
import { closeSql, sql } from "@/server/db";
import { getProject } from "@/server/projects";
import { handle } from "@/server/http";
import { captureTelegram, makeProject, resetDb } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);
afterEach(() => setAdapterOverride("telegram", null));

async function ownerConversation() {
  const { project, channel } = await makeProject();
  const p = await getProject(project.id);
  if (!p) throw new Error("project missing");
  const [customer] = await sql`INSERT INTO customers (project_id, channel, external_id)
    VALUES (${project.id}, 'telegram', ${"customer-" + project.id}) RETURNING id, external_id`;
  const [conversation] = await sql`INSERT INTO conversations (project_id, customer_id, channel_id, channel)
    VALUES (${project.id}, ${customer.id}, ${channel.id}, 'telegram') RETURNING id`;
  return { p, conversationId: conversation.id as string, projectId: project.id as string };
}

function send(p: NonNullable<Awaited<ReturnType<typeof getProject>>>, conversationId: string, text: string, key?: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (key !== undefined) headers["Idempotency-Key"] = key;
  const req = new Request(`http://x/api/admin/conversations/${conversationId}/send`, {
    method: "POST",
    headers,
    body: JSON.stringify({ text }),
  });
  return handle(async () => await dispatchAdmin(req, p, ["conversations", conversationId, "send"]) as Response)();
}

describe("owner message send idempotency (#292, #323)", () => {
  it("replays the original result for the same key and payload without a second provider send", async () => {
    const sent = captureTelegram();
    const owner = await ownerConversation();

    const first = await send(owner.p, owner.conversationId, "Your appointment is confirmed.", "reply-001");
    const firstBody = await first.json();
    const replay = await send(owner.p, owner.conversationId, "Your appointment is confirmed.", "reply-001");

    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual(firstBody);
    expect(sent).toHaveLength(1);
    const rows = await sql`SELECT id FROM messages WHERE project_id = ${owner.projectId} AND conversation_id = ${owner.conversationId} AND sender = 'owner'`;
    expect(rows).toHaveLength(1);
  });

  it("rejects reuse of a key with a different payload", async () => {
    const sent = captureTelegram();
    const owner = await ownerConversation();

    expect((await send(owner.p, owner.conversationId, "First message", "same-key")).status).toBe(200);
    const conflict = await send(owner.p, owner.conversationId, "Different message", "same-key");

    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ error: "idempotency_key_reused" });
    expect(sent).toHaveLength(1);
    const rows = await sql`SELECT id FROM messages WHERE conversation_id = ${owner.conversationId} AND sender = 'owner'`;
    expect(rows).toHaveLength(1);
  });

  it("blocks a concurrent duplicate while the original provider call is still pending", async () => {
    const owner = await ownerConversation();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let providerCalls = 0;
    const adapter: ChannelAdapter = {
      async sendText() {
        providerCalls += 1;
        await gate;
        return "provider-message-1";
      },
      async sendTyping() {},
      async downloadMedia() { throw new Error("not used"); },
    };
    setAdapterOverride("telegram", adapter);

    const firstPromise = send(owner.p, owner.conversationId, "One message", "concurrent-key");
    await new Promise((resolve) => setTimeout(resolve, 0));
    const duplicate = await send(owner.p, owner.conversationId, "One message", "concurrent-key");
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error: "idempotency_in_progress" });
    expect(providerCalls).toBe(1);

    release();
    const first = await firstPromise;
    expect(first.status).toBe(200);
    expect(providerCalls).toBe(1);
  });

  it("scopes identical keys to their own project and conversation", async () => {
    const firstOwner = await ownerConversation();
    const secondOwner = await ownerConversation();
    const sent = captureTelegram();

    const first = await send(firstOwner.p, firstOwner.conversationId, "First tenant", "shared-key");
    const second = await send(secondOwner.p, secondOwner.conversationId, "Second tenant", "shared-key");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(sent).toHaveLength(2);
    const firstRows = await sql`SELECT id FROM messages WHERE project_id = ${firstOwner.projectId} AND conversation_id = ${firstOwner.conversationId} AND sender = 'owner'`;
    const secondRows = await sql`SELECT id FROM messages WHERE project_id = ${secondOwner.projectId} AND conversation_id = ${secondOwner.conversationId} AND sender = 'owner'`;
    expect(firstRows).toHaveLength(1);
    expect(secondRows).toHaveLength(1);
  });

  it("allows independent keys to create independent owner messages", async () => {
    const sent = captureTelegram();
    const owner = await ownerConversation();

    const first = await send(owner.p, owner.conversationId, "First independent message", "key-one");
    const second = await send(owner.p, owner.conversationId, "Second independent message", "key-two");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect((await first.json()).id).not.toBe((await second.json()).id);
    expect(sent).toHaveLength(2);
    const rows = await sql`SELECT id FROM messages WHERE conversation_id = ${owner.conversationId} AND sender = 'owner'`;
    expect(rows).toHaveLength(2);
  });

  it("keeps legacy clients without a key working and rejects malformed keys", async () => {
    const sent = captureTelegram();
    const owner = await ownerConversation();

    expect((await send(owner.p, owner.conversationId, "Legacy one")).status).toBe(200);
    expect((await send(owner.p, owner.conversationId, "Legacy two")).status).toBe(200);
    const invalid = await send(owner.p, owner.conversationId, "Invalid key", "not a valid key");

    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: "invalid_idempotency_key" });
    expect(sent).toHaveLength(2);
  });
});
