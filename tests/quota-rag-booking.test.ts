import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeSql, sql } from "@/server/db";
import { handleTelegramWebhook } from "@/server/channels/telegram-service";
import { createBooking, freeSlots } from "@/server/engine/booking";
import { testChatSend } from "@/server/engine/testchat";
import { indexDocument, searchKnowledge } from "@/server/knowledge";
import { chunkText } from "@/server/knowledge/chunk";
import { getProject } from "@/server/projects";
import { zonedParts } from "@/server/time";
import { captureTelegram, drain, makeProject, resetDb, tgUpdate } from "./helpers";

afterAll(closeSql);
beforeEach(resetDb);

describe("free daily quota", () => {
  it("pauses AI replies when the daily limit is reached and alerts the owner once", async () => {
    process.env.DAILY_AI_REPLY_QUOTA = "2";
    try {
      const sent = captureTelegram();
      const { project, channel } = await makeProject();
      for (let i = 0; i < 4; i++) {
        await handleTelegramWebhook(channel.id, "whsecret", tgUpdate(100 + i, "Hello"));
        await drain();
      }
      expect(sent).toHaveLength(2);
      const alerts = await sql`SELECT * FROM notifications WHERE project_id = ${project.id} AND kind = 'limit'`;
      expect(alerts).toHaveLength(1);
      const [u] = await sql`SELECT ai_replies FROM usage_counters WHERE project_id = ${project.id}`;
      expect(u.ai_replies).toBe(2);
      // An owner API key lifts the quota.
      await sql`UPDATE projects SET own_api_key_enc = 'x' WHERE id = ${project.id}`;
      const { quotaFor } = await import("@/server/engine/usage");
      expect(quotaFor((await getProject(project.id))!)).toBeNull();
    } finally {
      process.env.DAILY_AI_REPLY_QUOTA = "200";
    }
  });
});

describe("knowledge base (RAG)", () => {
  it("chunks text with overlap", () => {
    const text = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} talks about topic ${i}.`).join(" ");
    const chunks = chunkText(text, 300, 50);
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((c) => c.length <= 360)).toBe(true);
  });

  it("answers from an indexed document and says it does not know otherwise", async () => {
    const { project } = await makeProject();
    const [doc] = await sql`INSERT INTO knowledge_documents (project_id, kind, title, raw_text)
      VALUES (${project.id}, 'text', 'Clinic info', ${"Our clinic has free parking behind the building for patients.\n\nWe accept Kaspi QR, cards and cash.\n\nChildren are treated from the age of 3 years."}) RETURNING id`;
    await indexDocument(doc.id);
    const [d] = await sql`SELECT status, chunk_count FROM knowledge_documents WHERE id = ${doc.id}`;
    expect(d.status).toBe("ready");
    expect(d.chunk_count).toBeGreaterThan(0);
    const hits = await searchKnowledge(project.id, "Is there parking?");
    expect(hits[0].content).toMatch(/parking/);

    const p = (await getProject(project.id))!;
    const r = await testChatSend(p, "s1", "Do you have parking for patients?");
    expect(r.status).toBe("sent");
    expect((r as { text: string }).text).toMatch(/free parking/);
    expect(((r as { trace: { retrieved: unknown[] } }).trace.retrieved).length).toBeGreaterThan(0);

    const r2 = await testChatSend(p, "s2", "Do you do laser eye surgery?");
    expect((r2 as { text: string }).text).toMatch(/clarify/);
    const missing = await sql`SELECT question FROM unanswered_questions WHERE project_id = ${project.id}`;
    expect(missing.map((m) => m.question)).toContain("Do you do laser eye surgery?");
  });
});

describe("knowledge base with an OpenRouter key in OPENAI_API_KEY", () => {
  // Built at runtime: a literal OpenRouter-shaped key would trip the secret scan (gitleaks).
  const OR_KEY = ["sk", "or", "v1", "0".repeat(60) + "b5ef"].join("-");
  const embedding = (n: number) => ({ data: Array.from({ length: n }, () => ({ embedding: Array.from({ length: 1536 }, (_, i) => (i === 0 ? 1 : 0)) })) });
  beforeEach(() => {
    // Production's setup: the OpenRouter key sits in OPENAI_API_KEY and OPENAI_BASE_URL is not set.
    vi.stubEnv("LLM_PROVIDER", "");
    vi.stubEnv("OPENAI_API_KEY", OR_KEY);
    vi.stubEnv("OPENAI_BASE_URL", "");
    vi.stubEnv("EMBEDDING_MODEL", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function addText() {
    const { project } = await makeProject();
    const [doc] = await sql`INSERT INTO knowledge_documents (project_id, kind, title, raw_text)
      VALUES (${project.id}, 'text', 'Coffee', 'We roast arabica every Monday and deliver across Almaty.') RETURNING id`;
    return doc.id as string;
  }

  it("indexes through OpenRouter with the vendor-prefixed embedding model, not through api.openai.com", async () => {
    const f = vi.fn(async (_url: string, init: RequestInit) => new Response(JSON.stringify(embedding(JSON.parse(String(init.body)).input.length)), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const id = await addText();
    await indexDocument(id);
    const [d] = await sql`SELECT status, error FROM knowledge_documents WHERE id = ${id}`;
    expect(d.error).toBeNull();
    expect(d.status).toBe("ready");
    expect(String(f.mock.calls[0][0])).toBe("https://openrouter.ai/api/v1/embeddings");
    expect(JSON.parse(String(f.mock.calls[0][1].body)).model).toBe("openai/text-embedding-3-small");
    expect(f.mock.calls[0][1].headers).toMatchObject({ Authorization: `Bearer ${OR_KEY}` });
  });

  it("never shows any part of the key in the error the owner sees", async () => {
    const masked = `sk-or-v1${"*".repeat(56)}b5ef`;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: `Incorrect API key provided: ${masked}. You can find your API key at https://platform.openai.com/account/api-keys.` } }), { status: 401 })));
    const id = await addText();
    await indexDocument(id);
    const [d] = await sql`SELECT status, error FROM knowledge_documents WHERE id = ${id}`;
    expect(d.status).toBe("error");
    expect(d.error).toMatch(/401/);
    expect(d.error).toContain("[key hidden]");
    expect(d.error).not.toMatch(/sk-or|b5ef/);
  });
});

describe("booking", () => {
  it("lists free slots inside working hours and prevents double booking", async () => {
    const { project } = await makeProject({ booking: true });
    const p = (await getProject(project.id))!;
    const slots = await freeSlots(p, { days: 7, limit: 100 });
    expect(slots.length).toBeGreaterThan(5);
    for (const s of slots) {
      const z = zonedParts(new Date(s.starts_at), "Asia/Almaty");
      expect(z.weekday).not.toBe(0); // closed on Sunday
      expect(z.hour).toBeGreaterThanOrEqual(9);
      expect(z.hour).toBeLessThan(18);
    }
    const first = slots[0];
    const b = await createBooking(p, { startsLocal: first.local.replace(" ", "T"), service: "Consultation", customerName: "Dana" });
    expect(b.ok).toBe(true);
    const again = await createBooking(p, { startsLocal: first.local.replace(" ", "T") });
    expect(again).toEqual({ ok: false, error: "slot_not_available" });
    const after = await freeSlots(p, { days: 7, limit: 100 });
    expect(after.find((s) => s.starts_at === first.starts_at)).toBeUndefined();
  });

  it("only one of several simultaneous bookings for the same slot succeeds (#5)", async () => {
    const { project } = await makeProject({ booking: true });
    const p = (await getProject(project.id))!;
    const [slot] = await freeSlots(p, { days: 7, limit: 1 });
    const local = slot.local.replace(" ", "T");
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => createBooking(p, { startsLocal: local, customerName: `Client ${i}` })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.error === "slot_not_available")).toBe(true);
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM bookings WHERE project_id = ${project.id} AND status = 'confirmed'`;
    expect(n).toBe(1);
  });

  it("the bot books through tools in the test chat", async () => {
    const { project } = await makeProject({ booking: true });
    const p = (await getProject(project.id))!;
    const r = await testChatSend(p, "b1", "I want to book an appointment");
    expect((r as { text: string }).text).toMatch(/nearest free times/);
    const slots = await freeSlots(p, { days: 3, limit: 1 });
    const r2 = await testChatSend(p, "b1", `${slots[0].local} please, my name is Dana`);
    expect((r2 as { text: string }).text).toMatch(/You are booked/);
    const bookings = await sql`SELECT * FROM bookings WHERE project_id = ${project.id}`;
    expect(bookings).toHaveLength(1);
    expect(bookings[0].customer_name).toBe("Dana");
    expect((await sql`SELECT kind FROM notifications WHERE project_id = ${project.id} AND kind = 'booking'`).length).toBe(1);
  });
});
