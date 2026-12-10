import { NextResponse } from "next/server";
import { createPowChallenge } from "@/server/captcha";
import { env } from "@/server/env";

export async function GET() {
  if (env.turnstileSecret && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) {
    return NextResponse.json({ kind: "turnstile", siteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ kind: "pow", ...createPowChallenge() }, { headers: { "Cache-Control": "no-store" } });
}
