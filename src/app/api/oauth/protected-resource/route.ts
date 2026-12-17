import { CORS, protectedResourceMetadata } from "@/server/oauth";

/** RFC 9728 metadata of the MCP endpoint; served at /.well-known/oauth-protected-resource[/api/mcp] (rewrite in next.config.ts). */
export function GET() {
  return Response.json(protectedResourceMetadata(), { headers: { ...CORS, "Cache-Control": "public, max-age=3600" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
