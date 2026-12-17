import { reportError } from "@/server/logger";
import { CORS, OAuthError, registerClient } from "@/server/oauth";

/** RFC 7591 dynamic client registration for MCP connectors (ChatGPT, Claude). Public; rate limited per IP. */
export async function POST(req: Request) {
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new OAuthError(400, "invalid_client_metadata", "Body must be JSON");
    }
    return Response.json(await registerClient(req, body), { status: 201, headers: { ...CORS, "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof OAuthError) return e.toResponse();
    await reportError(e, { where: "oauth.register" });
    return new OAuthError(500, "server_error", "Registration failed").toResponse();
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
