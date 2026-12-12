import { NextResponse } from "next/server";
import { hashIp } from "@/server/crypto";
import { pilotSchema, recordPilotRequest } from "@/server/engine/funnel";
import { clientIp, handle, HttpError } from "@/server/http";
import { rateLimit } from "@/server/ratelimit";

/** "Join the pilot" from the pricing section. Stores a contact for the team to write to; no payment is taken. */
export const POST = handle(async (req: Request) => {
  const rl = await rateLimit(`pilot:${hashIp(clientIp(req))}`, 5, 3600);
  if (!rl.ok) throw new HttpError(429, "rate_limited");
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "invalid_json");
  }
  await recordPilotRequest(pilotSchema.parse(raw));
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
