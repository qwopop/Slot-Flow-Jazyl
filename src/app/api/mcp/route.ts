import { NextResponse } from "next/server";
import { handleRpc } from "@/server/mcp";
import { clientIp, handle, HttpError } from "@/server/http";
import { mcpChallenge, requireMcpProject } from "@/server/oauth";
import { rateLimit } from "@/server/ratelimit";

/**
 * MCP endpoint for ChatGPT / Claude connectors. Auth: Authorization: Bearer <OAuth access token or admin token>.
 * A 401 carries WWW-Authenticate with the protected-resource metadata, which is how a client discovers OAuth (#357).
 */
export async function POST(req: Request) {
  return mcpChallenge(await handle(async () => {
    const ipRl = await rateLimit(`mcp-ip:${clientIp(req)}`, 120, 60);
    if (!ipRl.ok) throw new HttpError(429, "rate_limited");
    const p = await requireMcpProject(req);
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
    }
    const batch = Array.isArray(body);
    const msgs = (batch ? body : [body]) as Parameters<typeof handleRpc>[1][];
    if (msgs.length > 20) throw new HttpError(400, "invalid_input", "batch too large");
    const out = [];
    for (const m of msgs) {
      const r = await handleRpc(p, m);
      if (r) out.push(r);
    }
    if (!out.length) return new Response(null, { status: 202 });
    return NextResponse.json(batch ? out : out[0], { headers: { "Cache-Control": "no-store" } });
  })());
}

export function GET() {
  return NextResponse.json({ error: "method_not_allowed", message: "Use POST with JSON-RPC 2.0" }, { status: 405, headers: { Allow: "POST" } });
}
