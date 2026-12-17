/**
 * Seeds test tenants for the load tests (#37): N bots created through the same code as a real sign-up (minus the
 * captcha), each with a price list, working hours, the website widget, a (fake) Telegram bot and a Bitrix24 CRM
 * hook answered by the load-test fakes, plus a synthetic history of dialogs and leads so owner searches and filters
 * have rows to work on. Credentials go to a local JSON file for the load scripts (git-ignored, never committed).
 * Unlike scripts/seed.ts (one demo bot for a person to click through), this is bulk data for machines.
 *
 *   npm run loadtest:seed -- --bots 50 --history 40 --out load-test/.tenants.json
 *
 * Runs against whatever DATABASE_URL points to, with the target environment's ENCRYPTION_KEY (channel credentials are
 * encrypted with it). Refused when DEPLOY_ENV=prod. Every seeded row is marked as load-test data (niche "load-test",
 * bot names "LT n ...", customers "LT Customer n" with +7 700 000 xx xx numbers), so it is never mistaken for a real
 * business.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { closeSql, sql } from "@/server/db";
import { env } from "@/server/env";
import { generateBot } from "@/server/engine/generate";
import { createProject } from "@/server/projects";
import { enableWebChannel } from "@/server/channels/web";
import { connectTelegram } from "@/server/channels/telegram-service";
import { connectBitrix } from "@/server/integrations/bitrix24";
import { assertLoadTestAllowed, installOutboundFakes } from "@/server/load-test";

const { values: args } = parseArgs({
  options: {
    bots: { type: "string", default: "20" },
    history: { type: "string", default: "30" },
    out: { type: "string", default: "load-test/.tenants.json" },
  },
});

// Kazakhstan small-business niches the product targets (one per bot, round robin), in the three UI languages.
const NICHES: { description: string; locale: "en" | "kk" | "ru" }[] = [
  { description: "Барбершоп в Алматы: мужские стрижки, бритьё, укладка", locale: "ru" },
  { description: "Стоматология в Астане: лечение, чистка, имплантация", locale: "ru" },
  { description: "Салон красоты: маникюр, педикюр, брови и ресницы", locale: "ru" },
  { description: "Автосервис: замена масла, диагностика, шиномонтаж", locale: "ru" },
  { description: "Фитнес-студия: персональные тренировки и групповые занятия", locale: "ru" },
  { description: "Шымкенттегі ағылшын тілі курстары: топтық және жеке сабақтар", locale: "kk" },
  { description: "Массаж салоны: классикалық және спорттық массаж", locale: "kk" },
  { description: "Dog grooming studio in Almaty: bath, haircut, nail trim", locale: "en" },
];

const DAY: [string, string][] = [["09:00", "20:00"]];
const HOURS: Record<string, [string, string][]> = { mon: DAY, tue: DAY, wed: DAY, thu: DAY, fri: DAY, sat: [["10:00", "18:00"]], sun: [] };

const ASK = ["Здравствуйте, сколько стоит услуга?", "Есть свободное время завтра?", "Можно записаться на субботу?", "Сәлеметсіз бе, бағасы қанша?", "Hi, do you have a slot this week?"];
const REPLY = ["Здравствуйте! Стоимость указана в прайсе, хотите записаться?", "Да, есть свободные окна. На какое время вам удобно?", "Конечно! Оставьте имя и телефон, мы подтвердим."];

async function seedHistory(projectId: string, channelId: string, n: number) {
  for (let i = 0; i < n; i++) {
    const at = new Date(Date.now() - Math.floor(Math.random() * 30 * 86_400_000));
    const phone = `+7 700 000 ${String(Math.floor(i / 100) % 100).padStart(2, "0")} ${String(i % 100).padStart(2, "0")}`;
    const [c] = await sql`INSERT INTO customers (project_id, channel, external_id, name, phone, language)
      VALUES (${projectId}, 'web', ${`lt-history-${i}`}, ${`LT Customer ${i}`}, ${phone}, 'ru')
      ON CONFLICT (project_id, channel, external_id) DO UPDATE SET name = EXCLUDED.name RETURNING id`;
    const hasLead = i % 3 === 0;
    const [conv] = await sql`INSERT INTO conversations (project_id, customer_id, channel_id, channel, has_lead, booked, last_message_at, last_customer_message_at, last_bot_reply_at)
      VALUES (${projectId}, ${c.id}, ${channelId}, 'web', ${hasLead}, ${i % 7 === 0}, ${at}, ${at}, ${at})
      ON CONFLICT (project_id, customer_id) DO UPDATE SET last_message_at = EXCLUDED.last_message_at RETURNING id`;
    const turns = 2 + (i % 3);
    for (let t = 0; t < turns * 2; t++) {
      const inbound = t % 2 === 0;
      await sql`INSERT INTO messages (project_id, conversation_id, direction, sender, content, created_at)
        VALUES (${projectId}, ${conv.id}, ${inbound ? "in" : "out"}, ${inbound ? "customer" : "bot"},
          ${inbound ? ASK[(i + t) % ASK.length] : REPLY[(i + t) % REPLY.length]}, ${new Date(at.getTime() + t * 20_000)})`;
    }
    if (hasLead) {
      const status = ["new", "in_progress", "won", "lost"][i % 4];
      await sql`INSERT INTO leads (project_id, conversation_id, customer_id, name, phone, request, status, created_at, updated_at)
        VALUES (${projectId}, ${conv.id}, ${c.id}, ${`LT Customer ${i}`}, ${phone}, ${ASK[i % ASK.length]}, ${status}, ${at}, ${at})`;
    }
  }
}

async function main() {
  process.env.LOAD_TEST_MODE = "true";
  assertLoadTestAllowed();
  process.env.LOAD_TEST_FAKE_LATENCY_MS ??= "0";
  installOutboundFakes();
  const bots = Math.max(1, Number(args.bots));
  if (bots > 999) throw new Error("at most 999 bots per run (the bot id range of one run is 1000 wide)");
  const runBase = Math.floor(Date.now() / 1000) * 1000;
  const history = Math.max(0, Number(args.history));
  const out = args.out ?? "load-test/.tenants.json";
  const tenants = [];
  const started = Date.now();
  for (let i = 0; i < bots; i++) {
    const niche = NICHES[i % NICHES.length];
    const gen = await generateBot(niche.description, niche.locale);
    const { project, token } = await createProject({
      name: `LT ${i + 1} ${gen.name}`.slice(0, 80),
      description: niche.description,
      niche: "load-test",
      uiLanguage: niche.locale,
      model: env.defaultModel,
      prompt: gen.prompt,
      workingHours: HOURS,
    });
    for (const [s, it] of gen.priceItems.entries())
      await sql`INSERT INTO price_items (project_id, name, price, duration_minutes, sort) VALUES (${project.id}, ${it.name}, ${it.price}, 60, ${s})`;
    const web = await enableWebChannel(project.id);
    // A fake bot token whose numeric part is unique per tenant AND per run (the fake getMe returns it as the bot id).
    // A fixed range (900000000 + i) collided with the tenants an earlier run left in the database, and connectTelegram
    // refused the first bot with 409 bot_already_connected_elsewhere (#276). Start second x 1000 + i: 13 digits.
    const botId = runBase + i;
    await connectTelegram(project.id, `${botId}:${randomBytes(27).toString("base64url").slice(0, 35)}`);
    const [tg] = await sql`SELECT id, webhook_secret FROM channels WHERE project_id = ${project.id} AND type = 'telegram'`;
    await connectBitrix(project.id, `https://loadtest${i}.bitrix24.kz/rest/1/${randomBytes(8).toString("hex")}/`, "lead");
    await seedHistory(project.id, web.id, history);
    tenants.push({
      projectId: project.id,
      name: project.name,
      locale: niche.locale,
      adminToken: token,
      adminUrl: `${env.appUrl}/${niche.locale}/bot/${token}`,
      widgetKey: web.public_key,
      telegram: { channelId: tg.id as string, webhookSecret: tg.webhook_secret as string, botId },
    });
    if ((i + 1) % 10 === 0) console.log(`seeded ${i + 1}/${bots} bots`);
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ createdAt: new Date().toISOString(), appUrl: env.appUrl, tenants }, null, 2), { mode: 0o600 });
  console.log(`seeded ${bots} bots with ${history} dialogs each in ${((Date.now() - started) / 1000).toFixed(1)}s -> ${out}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeSql());
