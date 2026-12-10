import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatWithFallback, hasRealModel, modelChain, offeredModels, resetModelCooldowns } from "../src/server/llm";
import { interviewTurn } from "../src/server/engine/interview";
import { demoReply } from "../src/server/engine/demo";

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
  describe("OpenRouter key in the old variable plus a Groq key (typical local setup)", () => {
    beforeEach(() => {
      vi.stubEnv("GEMINI_API_KEY", "");
      vi.stubEnv("OPENROUTER_API_KEY", "");
      vi.stubEnv("OPENAI_API_KEY", "or-key");
      vi.stubEnv("OPENAI_BASE_URL", "https://openrouter.ai/api/v1");
      vi.stubEnv("DEFAULT_MODEL", "nvidia/nemotron-3.5-super-vl:free");
      vi.stubEnv("GROQ_API_KEY", "q-key");
    });

    const FREE = [
      "nvidia/nemotron-3-ultra-550b-a55b:free",
      "meta/muse-ember-1.1:free",
      "nvidia/nemotron-3.5-lightning:free",
      "google/gemma-4-26b-a4b-it:free",
    ];

    it("offers the four requested free models and the Groq models, all usable without an own key", () => {
      const offered = offeredModels();
      for (const id of [...FREE, "openai/gpt-oss-120b"]) {
        const m = offered.find((x) => x.id === id);
        expect(m, id).toBeTruthy();
        expect(m!.free, id).toBe(true);
      }
    });

    it("hides OpenAI models without an OpenAI key, and shows them (marked) once the bot has its own key", () => {
      expect(offeredModels().map((m) => m.id)).not.toContain("gpt-4.1");
      expect(offeredModels().map((m) => m.id)).not.toContain("gpt-4.1-mini");
      const withOwn = offeredModels(undefined, true);
      expect(withOwn.find((m) => m.id === "gpt-4.1")?.free).toBe(false);
      // an existing bot still sees its stored model, marked as not served by the platform
      const stored = offeredModels("gpt-4.1-mini").find((m) => m.id === "gpt-4.1-mini");
      expect(stored?.free).toBe(false);
    });

    it("sends each requested model to OpenRouter under its exact id with the OpenRouter key", async () => {
      for (const id of FREE) {
        const f = vi.fn().mockResolvedValue(ok("hi from " + id));
        vi.stubGlobal("fetch", f);
        const r = await chatWithFallback({ ...req, model: id });
        expect(r.model).toBe(id);
        expect(String(f.mock.calls[0][0])).toBe("https://openrouter.ai/api/v1/chat/completions");
        expect(JSON.parse(String(f.mock.calls[0][1].body)).model).toBe(id);
        expect(f.mock.calls[0][1].headers.Authorization).toBe("Bearer or-key");
      }
    });

    it("a Groq model uses the Groq key and endpoint", async () => {
      const f = vi.fn().mockResolvedValue(ok("fast"));
      vi.stubGlobal("fetch", f);
      await chatWithFallback({ ...req, model: "openai/gpt-oss-20b" });
      expect(String(f.mock.calls[0][0])).toBe("https://api.groq.com/openai/v1/chat/completions");
      expect(f.mock.calls[0][1].headers.Authorization).toBe("Bearer q-key");
    });

    it("when a free OpenRouter model is rate limited, another model (Groq or OpenRouter) answers", async () => {
      const f = vi.fn(async (url: string, init: { body: string }) => (JSON.parse(init.body).model === FREE[0] ? new Response("busy", { status: 429 }) : ok("backup")));
      vi.stubGlobal("fetch", f);
      const r = await chatWithFallback({ ...req, model: FREE[0] });
      expect(r.content).toBe("backup");
      expect(r.fallbackFrom).toBe(FREE[0]);
    });
  });

  describe("site features that are not the bot's own replies also use the configured models", () => {
    it("works with only a Groq key: the onboarding interview and the landing demo call Groq", async () => {
      vi.stubEnv("GEMINI_API_KEY", "");
      vi.stubEnv("OPENROUTER_API_KEY", "");
      vi.stubEnv("OPENAI_API_KEY", "");
      vi.stubEnv("DEFAULT_MODEL", "openai/gpt-oss-120b");
      expect(hasRealModel()).toBe(true);
      const f = vi.fn<(u: string) => Promise<Response>>(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ reply: "What are your hours?", profile: { business: "Barbershop", name: "Cut", services: [{ name: "Haircut", price: "5000" }] }, ready: false, suggestions: [] }) } }], usage: {} }), { status: 200 }));
      vi.stubGlobal("fetch", f);
      const r = await interviewTurn([{ role: "user", content: "Barbershop Cut" }], { business: "", name: "", services: [], hours: "", address: "", phone: "", website: "", notes: "" }, 0, "en");
      expect(JSON.stringify(r)).toContain("What are your hours?");
      expect(String(f.mock.calls[0][0])).toContain("api.groq.com");
      f.mockClear();
      const d = await demoReply([{ role: "user", content: "Barbershop Cut" }], "en");
      expect(d).toHaveProperty("text");
      expect(String(f.mock.calls[0][0])).toContain("api.groq.com");
    });

    it("falls back to the offline script when no provider key is set", () => {
      vi.stubEnv("GEMINI_API_KEY", "");
      vi.stubEnv("OPENROUTER_API_KEY", "");
      vi.stubEnv("OPENAI_API_KEY", "");
      vi.stubEnv("GROQ_API_KEY", "");
      expect(hasRealModel()).toBe(false);
    });
  });
});
