import { z } from "zod";
import { verifyCaptcha } from "./captcha";
import { hashIp } from "./crypto";
import { sql } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { generateBot } from "./engine/generate";
import { createProject, publicProject } from "./projects";
import { rateLimit } from "./ratelimit";

export const createSchema = z.object({
  description: z.string().trim().min(3).max(500),
  locale: z.enum(["en", "kk", "ru"]),
  timezone: z.string().max(64).optional(),
  captcha: z.string().min(1).max(4000),
});

/** Anonymous bot creation: CAPTCHA + per-IP daily limit, no account. Returns the secret admin token once. */
export async function createProjectFromRequest(input: z.infer<typeof createSchema>, ip: string) {
  if (!(await verifyCaptcha(input.captcha, ip))) throw new HttpError(400, "captcha_failed");
  const ipHash = hashIp(ip);
  const rl = await rateLimit(`create:${ipHash}`, env.maxBotsPerIpPerDay, 86400);
  if (!rl.ok) throw new HttpError(429, "daily_creation_limit");
  let tz = "Asia/Almaty";
  if (input.timezone) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: input.timezone });
      tz = input.timezone;
    } catch {
      /* keep default */
    }
  }
  try {
    const gen = await generateBot(input.description, input.locale);
    const { project, token } = await createProject({
      name: gen.name,
      description: input.description,
      niche: gen.niche,
      uiLanguage: input.locale,
      timezone: tz,
      model: env.defaultModel,
      prompt: gen.prompt,
      workingHours: gen.workingHours,
      ipHash,
    });
    for (const [i, it] of gen.priceItems.entries()) {
      await sql`INSERT INTO price_items (project_id, name, price, sort) VALUES (${project.id}, ${it.name}, ${it.price}, ${i})`;
    }
    for (const [i, f] of gen.faq.entries()) {
      await sql`INSERT INTO faq_items (project_id, question, answer, sort) VALUES (${project.id}, ${f.question}, ${f.answer}, ${i})`;
    }
    return { token, project: publicProject(project) };
  } catch (err) {
    // A failed creation must not use up the visitor's daily quota.
    await refundCreation(ipHash);
    throw err;
  }
}

async function refundCreation(ipHash: string) {
  const windowStart = new Date(Math.floor(Date.now() / 86400000) * 86400000);
  await sql`UPDATE rate_limits SET count = GREATEST(count - 1, 0) WHERE key = ${`create:${ipHash}`} AND window_start = ${windowStart}`.catch(() => {});
}
