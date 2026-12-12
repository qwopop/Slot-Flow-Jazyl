import { NextResponse } from "next/server";
import { hashIp } from "@/server/crypto";
import { eventSchema, recordBrowserEvent } from "@/server/engine/funnel";
import { clientIp, handle, HttpError } from "@/server/http";
import { rateLimit } from "@/server/ratelimit";

/** Landing view and pricing click beacons. Anonymous, rate limited per IP, nothing but the whitelisted fields is stored. */
export const POST = handle(async (req: Request) => {
  const rl = await rateLimit(`events:${hashIp(clientIp(req))}`, 60, 60);
  if (!rl.ok) throw new HttpError(429, "rate_limited");
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "invalid_json");
  }
  await recordBrowserEvent(eventSchema.parse(raw));
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
