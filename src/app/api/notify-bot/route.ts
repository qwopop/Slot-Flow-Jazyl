import { NextResponse } from "next/server";
import { reportError } from "@/server/logger";
import { handleNotifyBotUpdate } from "@/server/notify-bot";

export async function POST(req: Request) {
  try {
    const r = await handleNotifyBotUpdate(req.headers.get("x-telegram-bot-api-secret-token"), await req.json());
    return NextResponse.json({ ok: r.status === 200 }, { status: r.status });
  } catch (e) {
    await reportError(e, { where: "notify-bot" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
