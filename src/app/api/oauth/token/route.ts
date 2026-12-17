import { reportError } from "@/server/logger";
import { CORS, exchangeToken, OAuthError } from "@/server/oauth";

async function readForm(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(body).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  }
  return Object.fromEntries(new URLSearchParams(await req.text()));
}

/** OAuth token endpoint: authorization code (PKCE S256) and refresh token grants. Client auth per client. */
export async function POST(req: Request) {
  try {
    const tokens = await exchangeToken(req, await readForm(req));
    return Response.json(tokens, { headers: { ...CORS, "Cache-Control": "no-store", Pragma: "no-cache" } });
  } catch (e) {
    if (e instanceof OAuthError) return e.toResponse();
    await reportError(e, { where: "oauth.token" });
    return new OAuthError(500, "server_error", "Token request failed").toResponse();
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
