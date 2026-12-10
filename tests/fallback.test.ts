import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatWithFallback, modelChain, offeredModels, resetModelCooldowns } from "../src/server/llm";

const ok = (text: string) => new Response(JSON.stringify({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 3, completion_tokens: 2 } }), { status: 200 });
const req = { model: "gemini-3.5-flash", messages: [{ role: "user" as const, content: "hi" }] };

describe("multi-provider models with automatic fallback", () => {
  beforeEach(() => {
    vi.stubEnv("LLM_PROVIDER", "");
    vi.stubEnv("GEMINI_API_KEY", "g-key");
    vi.stubEnv("OPENROUTER_API_KEY", "o-key");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "q-key");
    resetModelCooldowns();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("only offers models whose provider has a key", () => {
    const ids = offeredModels().map((m) => m.id);
    expect(ids).toContain("gemini-3.5-flash");
    expect(ids).toContain("nvidia/nemotron-3.5-super-vl:free");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(offeredModels().map((m) => m.id)).not.toContain("gemini-3.5-flash");
  });

  it("routes Groq models to the Groq endpoint and hides them without a key", async () => {
    const f = vi.fn().mockResolvedValue(ok("from groq"));
    vi.stubGlobal("fetch", f);
    const r = await chatWithFallback({ ...req, model: "openai/gpt-oss-120b" });
    expect(r.model).toBe("openai/gpt-oss-120b");
    expect(String(f.mock.calls[0][0])).toContain("api.groq.com");
    vi.stubEnv("GROQ_API_KEY", "");
    expect(offeredModels().map((m) => m.id)).not.toContain("openai/gpt-oss-120b");
  });

  it("keeps working with the older setup: OPENAI_BASE_URL pointed at Gemini, key in OPENAI_API_KEY", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "g-key");
    vi.stubEnv("OPENAI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai");
    vi.stubEnv("DEFAULT_MODEL", "gemini-3.5-flash-lite");
    const ids = modelChain("gemini-3.5-flash-lite").map((m) => m.id);
    expect(ids).toContain("gemini-3.5-flash-lite");
    expect(ids).not.toContain("gpt-4.1-mini"); // OpenAI models are not reachable on the Gemini endpoint
    const f = vi.fn().mockResolvedValue(ok("legacy"));
    vi.stubGlobal("fetch", f);
    const r = await chatWithFallback({ ...req, model: "gemini-3.5-flash-lite" });
    expect(r.content).toBe("legacy");
    expect(String(f.mock.calls[0][0])).toContain("generativelanguage.googleapis.com");
  });

  it("chain starts with the chosen model and skips unavailable providers", () => {
    const ids = modelChain("gemini-3.5-flash").map((m) => m.id);
    expect(ids[0]).toBe("gemini-3.5-flash");
    expect(ids).not.toContain("gpt-4.1-mini"); // no OpenAI key
    expect(ids).toContain("nvidia/nemotron-3.5-super-vl:free");
  });

  it("uses the chosen model when it works", async () => {
    const f = vi.fn().mockResolvedValue(ok("from gemini"));
    vi.stubGlobal("fetch", f);
    const r = await chatWithFallback(req);
    expect(r.content).toBe("from gemini");
    expect(r.model).toBe("gemini-3.5-flash");
    expect(r.fallbackFrom).toBeUndefined();
    expect(String(f.mock.calls[0][0])).toContain("generativelanguage.googleapis.com");
  });

  it("replaces a rate-limited model with the next one and remembers the cooldown", async () => {
    const f = vi.fn(async (url: string) => (url.includes("generativelanguage") ? new Response("quota", { status: 429 }) : ok("from fallback")));
    vi.stubGlobal("fetch", f);
    const r = await chatWithFallback(req);
    expect(r.content).toBe("from fallback");
    expect(r.model).not.toBe("gemini-3.5-flash");
    expect(r.fallbackFrom).toBe("gemini-3.5-flash");
    const geminiCalls = () => f.mock.calls.filter((c) => String(c[0]).includes("generativelanguage")).length;
    const before = geminiCalls();
    await chatWithFallback(req); // gemini is cooling down: not retried
    expect(geminiCalls()).toBe(before);
  });

  it("throws only when every model fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 503 })));
    await expect(chatWithFallback(req)).rejects.toThrow(/503/);
  });
});
