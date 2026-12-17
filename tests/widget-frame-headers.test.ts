import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

async function headersFor(source: string) {
  const rules = (await nextConfig.headers?.()) ?? [];
  const rule = rules.find((r) => r.source === source);
  if (!rule) throw new Error(`no header rule for ${source}`);
  return Object.fromEntries(rule.headers.map((h) => [h.key, h.value]));
}

describe("website chat framing headers", () => {
  it("lets any site frame the chat, including a page opened from a local file", async () => {
    const h = await headersFor("/widget/:key");
    expect(h["X-Frame-Options"]).toBeUndefined();
    const ancestors = h["Content-Security-Policy"].split(/\s+/);
    expect(ancestors[0]).toBe("frame-ancestors");
    // "*" covers only http(s)/ws(s); Chrome refused the chat inside file:///.../test.html with "frame-ancestors *" alone.
    expect(ancestors).toEqual(expect.arrayContaining(["*", "file:", "blob:", "data:"]));
  });

  it("keeps every other page unframeable by other sites", async () => {
    const h = await headersFor("/:path((?!widget/).*)");
    expect(h["X-Frame-Options"]).toBe("SAMEORIGIN");
  });
});
