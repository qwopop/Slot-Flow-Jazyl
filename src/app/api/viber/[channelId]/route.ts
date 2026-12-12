import { NextResponse } from "next/server";
import { handleViberWebhook } from "@/server/channels/viber";
import { reportError } from "@/server/logger";

/** Webhook for the Viber channel. Every call is signed (X-Viber-Content-Signature, HMAC-SHA256 of the body with the bot token). */
export async function POST(req: Request, ctx: { params: Promise<{ channelId: string }> }) {
  const { channelId } = await ctx.params;
  const raw = await req.text();
  if (raw.length > 1_000_000) return NextResponse.json({ ok: false }, { status: 413 });
  try {
    const r = await handleViberWebhook(channelId, raw, req.headers.get("x-viber-content-signature"));
    return NextResponse.json({ ok: r.status === 200 }, { status: r.status });
  } catch (e) {
    await reportError(e, { where: "viber.webhook", channelId });
    // A 500 makes Viber retry; ingestion is idempotent thanks to message deduplication.
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
