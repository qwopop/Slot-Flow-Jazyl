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
await closeSql();
writeFileSync(join(import.meta.dirname, ".seed.json"), JSON.stringify({ token, widgetKey: channel.public_key }));
