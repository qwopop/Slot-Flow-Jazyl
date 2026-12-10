import { NextResponse } from "next/server";
import { clientIp, handle } from "@/server/http";
import { messageSchema, widgetMessages, widgetPublicConfig, widgetSend, SESSION_RE } from "@/server/channels/web";
import { HttpError } from "@/server/http";

const noStore = { "Cache-Control": "no-store" };

/** GET ?session=…&after=…  → widget settings + the visitor's messages. Without a session only the settings. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ key: string }> }) => {
  const { key } = await ctx.params;
  const url = new URL(req.url);
  const session = url.searchParams.get("session");
  const config = await widgetPublicConfig(key);
  if (!session) return NextResponse.json({ config, messages: [], waiting: false }, { headers: { ...noStore, "Access-Control-Allow-Origin": "*" } });
  if (!SESSION_RE.test(session)) throw new HttpError(400, "invalid_input");
  const r = await widgetMessages(key, clientIp(req), session, url.searchParams.get("after") ?? undefined);
  return NextResponse.json({ config, ...r }, { headers: noStore });
});

/** POST {session, text} → store the visitor's message and queue the AI reply. */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ key: string }> }) => {
  const { key } = await ctx.params;
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "invalid_json");
  }
  const r = await widgetSend(key, clientIp(req), messageSchema.parse(raw));
  return NextResponse.json(r, { headers: noStore });
});
