import { describe, expect, it } from "vitest";
import { randomCode } from "../src/server/crypto";
import { GEMINI_HOST, hostIs, OPENROUTER_HOST } from "../src/server/llm/hosts";
import { legacyHost } from "../src/server/llm";

// Fixes for the CodeQL alerts on main (#234). Alert 7 (email cursor) is covered by the email polling tests.

describe("provider host matching (CodeQL alerts 1 and 2)", () => {
  it("accepts the real host and its subdomains", () => {
    expect(hostIs("https://openrouter.ai/api/v1", OPENROUTER_HOST)).toBe(true);
    expect(hostIs("https://generativelanguage.googleapis.com/v1beta/openai", GEMINI_HOST)).toBe(true);
    expect(hostIs("https://eu.openrouter.ai/api/v1", OPENROUTER_HOST)).toBe(true);
    expect(hostIs("HTTPS://OPENROUTER.AI/api", OPENROUTER_HOST)).toBe(true);
  });

  it("refuses lookalikes that a substring check would accept", () => {
    for (const u of ["https://openrouter.ai.evil.test/api/v1", "https://evil.test/?openrouter.ai", "https://evil.test/openrouter.ai/v1", "https://notopenrouter.ai/v1", "not a url openrouter.ai"]) {
      expect(hostIs(u, OPENROUTER_HOST), u).toBe(false);
    }
    expect(hostIs("https://generativelanguage.googleapis.com.evil.test/v1", GEMINI_HOST)).toBe(false);
  });

  it("legacyHost() only lends the OpenAI key to the real Gemini or OpenRouter host", () => {
    expect(legacyHost("https://openrouter.ai/api/v1")).toBe("openrouter");
    expect(legacyHost("https://generativelanguage.googleapis.com/v1beta/openai")).toBe("gemini");
    expect(legacyHost("https://api.openai.com/v1")).toBeNull();
    expect(legacyHost("https://openrouter.ai.evil.test/api/v1")).toBeNull();
    expect(legacyHost("https://evil.test/generativelanguage.googleapis.com")).toBeNull();
  });
});

describe("randomCode (CodeQL alert 5)", () => {
  it("keeps the length and the unambiguous alphabet, and uses every character", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const c = randomCode(8);
      expect(c).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
      for (const ch of c) seen.add(ch);
    }
    expect(seen.size).toBe(32);
    expect(randomCode(6)).toHaveLength(6);
  });
});
