import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkAi, resetModelCooldowns } from "../src/server/llm";

const ok = (text: string) => new Response(JSON.stringify({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 3, completion_tokens: 2 } }), { status: 200 });
const KEY = ["g", "e", "m", "i", "n", "i", "-", "s", "e", "c", "r", "e", "t", "-", "v", "a", "l", "u", "e"].join(""); // built at runtime: not a real key

describe("ai:check", () => {
  beforeEach(() => {
    vi.stubEnv("LLM_PROVIDER", "");
    vi.stubEnv("GEMINI_API_KEY", KEY);
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("DEFAULT_MODEL", "gemini-3.5-flash-lite");
    resetModelCooldowns();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("reports each servable model as ok when it answers", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => ok("ok"))); // a fresh Response per call: a body can be read once
    const r = await checkAi();
    expect(r.mode).toBe("real");
    expect(r.results.map((x) => x.model)).toEqual(expect.arrayContaining(["gemini-3.5-flash-lite", "gemini-3.5-flash"]));
    expect(r.results.every((x) => x.ok)).toBe(true);
  });

  it("shows the provider's own error for a rejected key, and never the key", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify({ error: { code: 400, message: "Please pass a valid API key", status: "INVALID_ARGUMENT" } }), { status: 400 })));
    const r = await checkAi();
    const lite = r.results.find((x) => x.model === "gemini-3.5-flash-lite")!;
    expect(lite).toMatchObject({ provider: "gemini", ok: false });
    expect(lite.detail).toContain("valid API key");
    expect(JSON.stringify(r)).not.toContain(KEY);
  });

  it("reports a network failure per model instead of throwing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("getaddrinfo ENOTFOUND generativelanguage.googleapis.com")));
    const r = await checkAi();
    expect(r.results.length).toBeGreaterThan(0);
    expect(r.results.every((x) => !x.ok && x.detail.includes("ENOTFOUND"))).toBe(true);
  });

  it("explains the offline mode: forced by LLM_PROVIDER=mock, or no provider key at all", async () => {
    vi.stubEnv("LLM_PROVIDER", "mock");
    const forced = await checkAi();
    expect(forced).toMatchObject({ mode: "mock", results: [] });
    expect(forced.note).toContain("LLM_PROVIDER=mock");
    vi.stubEnv("LLM_PROVIDER", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    const none = await checkAi();
    expect(none.mode).toBe("mock");
    expect(none.note).toMatch(/no API key/i);
  });
});
