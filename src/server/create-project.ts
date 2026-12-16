import { z } from "zod";
import { isValidPilotCode } from "./branding";
import { verifyCaptcha } from "./captcha";
import { hashIp } from "./crypto";
import { sql } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { attributionSchema, recordProjectEvent } from "./engine/funnel";
import { generateBot } from "./engine/generate";
import { parseHours, profileFacts, profileSchema } from "./engine/interview";
import { enqueue } from "./queue";
import { createProject, publicProject } from "./projects";
import { rateLimit } from "./ratelimit";

export const createSchema = attributionSchema.extend({
  description: z.string().trim().min(3).max(500),
  locale: z.enum(["en", "kk", "ru"]),
  timezone: z.string().max(64).optional(),
  website: z.string().trim().max(300).optional(),
  /** Answers collected by the onboarding chat. When present they override what the generator would guess. */
  profile: profileSchema.optional(),
  captcha: z.string().min(1).max(4000),
  /** Pilot code from an agency link (#216). A valid one creates the bot without SlotFlow branding; any other is ignored. */
  agencyCode: z.string().trim().max(100).optional(),
});

/** Anonymous bot creation: CAPTCHA + per-IP daily limit, no account. Returns the secret admin token once. */
export async function createProjectFromRequest(input: z.infer<typeof createSchema>, ip: string) {
  if (!(await verifyCaptcha(input.captcha, ip))) throw new HttpError(400, "captcha_failed");
  const ipHash = hashIp(ip);
  // The daily cap protects the public site; it is not applied while developing locally.
  const isLocal = process.env.NODE_ENV !== "production" || /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1|localhost)$/.test(ip);
  const limited = !isLocal && env.maxBotsPerIpPerDay > 0;
  if (limited) {
    const rl = await rateLimit(`create:${ipHash}`, env.maxBotsPerIpPerDay, 86400);
    if (!rl.ok) throw new HttpError(429, "daily_creation_limit");
  }
  try {
    return await build(input, ipHash);
  } catch (err) {
    // A failed creation must not use up the visitor's daily quota.
    if (limited) await refundCreation(ipHash);
    throw err;
  }
}

async function build(input: z.infer<typeof createSchema>, ipHash: string) {
  let tz = "Asia/Almaty";
  if (input.timezone) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: input.timezone });
      tz = input.timezone;
    } catch {
      /* keep default */
    }
  }
  const prof = input.profile;
  const gen = await generateBot(prof?.business || input.description, input.locale, prof?.website || input.website);
  if (prof) {
    if (prof.name) gen.name = prof.name;
    else if (!/[«"“']/.test(prof.business) && prof.business.length <= 60) gen.name = prof.business;
    if (prof.services.length) gen.priceItems = prof.services.filter((s) => s.name).map((s) => ({ name: s.name, price: s.price }));
    const hrs = parseHours(prof.hours);
    if (hrs) gen.workingHours = hrs;
    gen.prompt += profileFacts(prof, input.locale);
  }
  const { project, token } = await createProject({
    name: gen.name,
    description: prof?.business || input.description,
    niche: gen.niche,
    uiLanguage: input.locale,
    timezone: tz,
    model: env.defaultModel,
    prompt: gen.prompt,
    workingHours: gen.workingHours,
    ipHash,
    hideBranding: isValidPilotCode(input.agencyCode),
  });
  for (const [i, it] of gen.priceItems.entries()) {
    await sql`INSERT INTO price_items (project_id, name, price, sort) VALUES (${project.id}, ${it.name}, ${it.price}, ${i})`;
  }
  for (const [i, f] of gen.faq.entries()) {
    await sql`INSERT INTO faq_items (project_id, question, answer, sort) VALUES (${project.id}, ${f.question}, ${f.answer}, ${i})`;
  }
  if (gen.source) {
    // The page the bot was built from also becomes its knowledge base, so replies are grounded in it.
    const [doc] = await sql`INSERT INTO knowledge_documents (project_id, kind, title, source, raw_text) VALUES (${project.id}, 'url', ${gen.source.title.slice(0, 200)}, ${gen.source.url}, ${gen.source.text.slice(0, 2_000_000)}) RETURNING id`;
    await enqueue("index_document", { documentId: doc.id });
  }
  await recordProjectEvent(project.id, "bot_created", input);
  return { token, project: publicProject(project) };
}

async function refundCreation(ipHash: string) {
  const windowStart = new Date(Math.floor(Date.now() / 86400000) * 86400000);
  await sql`UPDATE rate_limits SET count = GREATEST(count - 1, 0) WHERE key = ${`create:${ipHash}`} AND window_start = ${windowStart}`.catch(() => {});
}
