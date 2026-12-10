import { NextResponse } from "next/server";
import { handleTelegramWebhook } from "@/server/channels/telegram-service";
import { reportError } from "@/server/logger";

export async function POST(req: Request, ctx: { params: Promise<{ channelId: string }> }) {
  const { channelId } = await ctx.params;
  let update;
  try {
    update = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  try {
    const r = await handleTelegramWebhook(channelId, req.headers.get("x-telegram-bot-api-secret-token"), update);
    return NextResponse.json({ ok: r.status === 200 }, { status: r.status });
  } catch (e) {
    await reportError(e, { where: "telegram.webhook", channelId });
    // 500 makes Telegram retry; ingestion is idempotent thanks to message deduplication.
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
