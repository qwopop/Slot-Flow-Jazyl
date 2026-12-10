import "dotenv/config";
import { closeSql, sql } from "@/server/db";
import { env } from "@/server/env";
import { createProject } from "@/server/projects";

/**
 * Create a demo bot with invented sample data (no real businesses) and print its admin link.
 * Usage: npm run db:seed [-- --locale ru]
 */
async function main() {
  const i = process.argv.indexOf("--locale");
  const locale = (i > 0 ? process.argv[i + 1] : "ru") as "en" | "kk" | "ru";
  const { project, token } = await createProject({
    name: "Demo Dental (sample data)",
    description: "Sample dental clinic in Almaty. Invented demo data.",
    niche: "dentistry",
    uiLanguage: locale,
    timezone: "Asia/Almaty",
    model: env.defaultModel,
    prompt:
      "You are the friendly administrator of a sample dental clinic in Almaty. Answer briefly, use only the price list and FAQ, offer a consultation and ask for the customer's name and phone number to book.",
    workingHours: {
      mon: [["09:00", "20:00"]], tue: [["09:00", "20:00"]], wed: [["09:00", "20:00"]], thu: [["09:00", "20:00"]], fri: [["09:00", "20:00"]],
      sat: [["10:00", "16:00"]], sun: [],
    },
  });
  const prices: [string, string, number][] = [
    ["Consultation / Консультация / Кеңес", "5 000 ₸", 30],
    ["Professional teeth cleaning / Профессиональная чистка зубов / Тістерді кәсіби тазалау", "25 000 ₸", 60],
    ["Caries treatment / Лечение кариеса / Тісжегіні емдеу", "from 18 000 ₸", 60],
    ["Teeth whitening / Отбеливание зубов / Тістерді ағарту", "60 000 ₸", 90],
    ["Dental implant / Имплантация / Тіс импланты", "", 120],
  ];
  for (const [n, [name, price, dur]] of prices.entries()) {
    await sql`INSERT INTO price_items (project_id, name, price, duration_minutes, sort) VALUES (${project.id}, ${name}, ${price}, ${dur}, ${n})`;
  }
  await sql`INSERT INTO faq_items (project_id, question, answer, sort) VALUES
    (${project.id}, 'Do you have parking?', 'Yes, free parking next to the entrance (demo data).', 0),
    (${project.id}, 'Can I pay by Kaspi?', 'Yes, Kaspi QR and cards are accepted (demo data).', 1)`;
  await sql`UPDATE projects SET booking = ${sql.json({ enabled: true, slot_minutes: 60, days_ahead: 14 })}::jsonb,
    business_info = ${sql.json({ address: "Demo street 1, Almaty", phone: "+7 700 000 00 00" })}::jsonb WHERE id = ${project.id}`;
  console.log(`Demo bot created: ${project.name}`);
  // nosemgrep: slotflow-secret-in-log -- local development seed: printing the owner link is its purpose
  console.log(`Admin link: ${env.appUrl}/${locale}/bot/${token}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(closeSql);
