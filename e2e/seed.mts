/** Migrates nothing; seeds one business with a price list and an enabled website widget into the E2E database and writes e2e/.seed.json. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { closeSql, sql } from "../src/server/db";
import { enableWebChannel } from "../src/server/channels/web";
import { createProject } from "../src/server/projects";

await sql`TRUNCATE projects, jobs, rate_limits, heartbeats, audit_log RESTART IDENTITY CASCADE`;
const { project, token } = await createProject({
  name: "E2E Dental",
  description: "Dental clinic in Almaty",
  uiLanguage: "en",
  model: "gpt-4.1-mini",
  prompt: "You are the assistant of E2E Dental.",
  workingHours: { mon: [["09:00", "18:00"]], tue: [["09:00", "18:00"]], wed: [["09:00", "18:00"]], thu: [["09:00", "18:00"]], fri: [["09:00", "18:00"]], sat: [], sun: [] },
});
await sql`INSERT INTO price_items (project_id, name, price, sort) VALUES (${project.id}, 'Teeth cleaning', '25 000 ₸', 0)`;
const channel = await enableWebChannel(project.id);
// One night conversation answered by the bot (23:00 / 23:01 Almaty, two days ago) for the analytics night tile (#270).
const [cu] = await sql`INSERT INTO customers (project_id, channel, external_id) VALUES (${project.id}, 'telegram', 'e2e-night') RETURNING id`;
const [cv] = await sql`INSERT INTO conversations (project_id, customer_id, channel) VALUES (${project.id}, ${cu.id}, 'telegram') RETURNING id`;
for (const [direction, sender, at] of [["in", "customer", "23:00"], ["out", "bot", "23:01"]]) {
  await sql`INSERT INTO messages (project_id, conversation_id, direction, sender, content, created_at)
    VALUES (${project.id}, ${cv.id}, ${direction}, ${sender}, 'night', (((now() AT TIME ZONE 'Asia/Almaty')::date - 2) + ${at}::time) AT TIME ZONE 'Asia/Almaty')`;
}
await closeSql();
writeFileSync(join(import.meta.dirname, ".seed.json"), JSON.stringify({ token, widgetKey: channel.public_key }));
