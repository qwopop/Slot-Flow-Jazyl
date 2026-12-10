import { NextResponse } from "next/server";
import { handleWhatsappWebhook, verifyWebhook } from "@/server/channels/whatsapp";
import { reportError } from "@/server/logger";

/** Meta's webhook handshake: echo hub.challenge when hub.verify_token matches. */
export async function GET(req: Request, ctx: { params: Promise<{ channelId: string }> }) {
  const { channelId } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const challenge = await verifyWebhook(channelId, q.get("hub.mode"), q.get("hub.verify_token"), q.get("hub.challenge"));
  if (challenge === null) return new NextResponse("forbidden", { status: 403 });
  return new NextResponse(challenge, { status: 200, headers: { "content-type": "text/plain" } });
}

export async function POST(req: Request, ctx: { params: Promise<{ channelId: string }> }) {
  const { channelId } = await ctx.params;
  const raw = await req.text();
  if (raw.length > 1_000_000) return NextResponse.json({ ok: false }, { status: 413 });
  try {
    const r = await handleWhatsappWebhook(channelId, raw, req.headers.get("x-hub-signature-256"));
    return NextResponse.json({ ok: r.status === 200 }, { status: r.status });
  } catch (e) {
    await reportError(e, { where: "whatsapp.webhook", channelId });
    // A 500 makes Meta retry; ingestion is idempotent thanks to message deduplication.
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
