import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "@/server/db";
import { env } from "@/server/env";
import { clientIp } from "@/server/http";
import { createMockProvider } from "@/server/llm/mock";
import { assertLoadTestAllowed, fakeCallCounts, installOutboundFakes, uninstallOutboundFakes } from "@/server/load-test";
import { createProject } from "@/server/projects";
import { connectTelegram } from "@/server/channels/telegram-service";
import { connectBitrix, syncLeadToBitrix } from "@/server/integrations/bitrix24";

const saved = { ...process.env };
beforeEach(() => {
  process.env.LOAD_TEST_MODE = "true";
  process.env.LOAD_TEST_FAKE_LATENCY_MS = "0";
  process.env.LOAD_TEST_LLM_LATENCY_MS = "0";
});
afterEach(() => {
  uninstallOutboundFakes();
  vi.unstubAllGlobals();
  process.env = { ...saved };
});

const req = (headers: Record<string, string>) => new Request("https://slotflow.test/api/widget/x", { headers });

describe("load-test mode (#37)", () => {
  it("refuses to start on the production deployment", () => {
    expect(() => assertLoadTestAllowed({ LOAD_TEST_MODE: "true", DEPLOY_ENV: "prod", NODE_ENV: "production" })).toThrow(/refused/);
    expect(() => assertLoadTestAllowed({ LOAD_TEST_MODE: "true", DEPLOY_ENV: "dev", NODE_ENV: "production" })).not.toThrow();
    expect(() => assertLoadTestAllowed({ DEPLOY_ENV: "prod", NODE_ENV: "production" })).not.toThrow();
  });

  it("always uses the offline model, even when a real key and provider are configured", () => {
    process.env.LLM_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "sk-test-not-real";
    expect(env.llmProvider).toBe("mock");
    expect(env.forceMock).toBe(true);
    delete process.env.LOAD_TEST_MODE;
    expect(env.llmProvider).toBe("openai");
  });

  it("the mock model answers after a model-like delay", async () => {
    process.env.LOAD_TEST_LLM_LATENCY_MS = "60";
    const t = Date.now();
    await createMockProvider().chat({ model: "m", messages: [{ role: "user", content: "hi" }] } as never);
    expect(Date.now() - t).toBeGreaterThanOrEqual(25);
  });

  it("treats x-load-test-client as the visitor only in load-test mode", () => {
    expect(clientIp(req({ "x-load-test-client": "vu-17", "x-forwarded-for": "203.0.113.5" }))).toBe("lt-vu-17");
    expect(clientIp(req({ "x-load-test-client": "bad value!", "x-forwarded-for": "203.0.113.5" }))).toBe("203.0.113.5");
    delete process.env.LOAD_TEST_MODE;
    // Outside load-test mode the header must not let anyone pick their own rate-limit bucket.
    expect(clientIp(req({ "x-load-test-client": "vu-17", "x-forwarded-for": "203.0.113.5" }))).toBe("203.0.113.5");
  });

  it("answers external APIs with fakes and lets internal hosts through", async () => {
    const real = vi.fn(async () => new Response("internal"));
    vi.stubGlobal("fetch", real);
    installOutboundFakes();
    const me = await (await fetch("https://api.telegram.org/bot900000123:abc/getMe", { method: "POST", body: "{}" })).json();
    expect(me.result.id).toBe(900000123);
    const sent = await (await fetch("https://api.telegram.org/bot900000123:abc/sendMessage", { method: "POST", body: JSON.stringify({ chat_id: 5, text: "x" }) })).json();
    expect(sent.result.message_id).toBeGreaterThan(0);
    expect((await fetch("https://api.openai.com/v1/chat/completions", { method: "POST" })).status).toBe(503);
    expect((await fetch("https://some-customer-webhook.example.com/hook", { method: "POST" })).status).toBe(200);
    expect(real).not.toHaveBeenCalled();
    await fetch("http://otel-collector.observability.svc:4318/v1/traces");
    await fetch("http://10.1.2.3:8080/x");
    expect(real).toHaveBeenCalledTimes(2);
    expect(fakeCallCounts()).toMatchObject({ telegram: 2, llm: 1, other: 1 });
  });

  it("seeded tenants connect Telegram and Bitrix24 and sync leads through the fakes", async () => {
    installOutboundFakes();
    const { project } = await createProject({ name: "LT test", description: "load test", uiLanguage: "ru", model: "m", prompt: "p", niche: "load-test" });
    await connectTelegram(project.id, "900000777:" + "a".repeat(35));
    const [tg] = await sql`SELECT external_id, status FROM channels WHERE project_id = ${project.id} AND type = 'telegram'`;
    expect(tg).toMatchObject({ external_id: "900000777", status: "active" });

    await connectBitrix(project.id, "https://loadtest.bitrix24.kz/rest/1/abcdef0123456789/", "lead");
    const [lead] = await sql`INSERT INTO leads (project_id, name, phone, request) VALUES (${project.id}, 'LT Customer', '+7 700 000 00 01', 'cut') RETURNING id`;
    await syncLeadToBitrix({ projectId: project.id, leadId: lead.id });
    const [link] = await sql`SELECT count(*)::int AS n FROM bitrix24_links WHERE project_id = ${project.id}`;
    expect(link.n).toBe(1);
    expect(fakeCallCounts().bitrix24).toBeGreaterThan(0);
  });
});
