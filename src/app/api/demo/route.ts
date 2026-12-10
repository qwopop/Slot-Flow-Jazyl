import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyCaptcha } from "@/server/captcha";
import { hashIp } from "@/server/crypto";
import { env } from "@/server/env";
import { demoReply, DEMO_MAX_MESSAGES, issueDemoSession, verifyDemoSession } from "@/server/engine/demo";
import { clientIp, handle, HttpError } from "@/server/http";
import { rateLimit } from "@/server/ratelimit";

const schema = z.object({
  locale: z.enum(["en", "kk", "ru"]),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(1000) })).min(1).max(DEMO_MAX_MESSAGES * 2 + 1),
  session: z.string().max(200).optional(),
  captcha: z.string().max(4000).optional(),
});

export const POST = handle(async (req: Request) => {
  const input = schema.parse(await req.json());
  const ip = clientIp(req);
  let session = input.session;
  if (!verifyDemoSession(session)) {
    if (!(await verifyCaptcha(input.captcha, ip))) throw new HttpError(400, "captcha_failed");
    session = issueDemoSession();
  }
  const rl = await rateLimit(`demo:${hashIp(ip)}`, env.demoPerIpPerHour, 3600);
  if (!rl.ok) throw new HttpError(429, "rate_limited");
  if (env.killSwitch) throw new HttpError(503, "paused");
  const r = await demoReply(input.history, input.locale);
  if ("error" in r) throw new HttpError(r.error === "limit" ? 400 : 503, r.error ?? "error");
  return NextResponse.json({ ...r, session });
});
