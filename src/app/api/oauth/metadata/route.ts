import { authorizationServerMetadata, CORS } from "@/server/oauth";

/** RFC 8414 authorization-server metadata; served at /.well-known/oauth-authorization-server (rewrite in next.config.ts). */
export function GET() {
  return Response.json(authorizationServerMetadata(), { headers: { ...CORS, "Cache-Control": "public, max-age=3600" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
