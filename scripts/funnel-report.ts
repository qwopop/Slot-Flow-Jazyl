/**
 * Acquisition funnel and pricing-intent report for the team (#38, #39): conversion per step and per UTM source.
 *   npm run funnel:report -- --days 30
 * Reads the database DATABASE_URL points to; prints text, or JSON with --json.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
import { parseArgs } from "node:util";
import { closeSql } from "@/server/db";
import { funnelReport } from "@/server/engine/funnel";

const { values } = parseArgs({ options: { days: { type: "string", default: "0" }, json: { type: "boolean", default: false } } });
const days = Number(values.days);
const report = await funnelReport(days > 0 ? new Date(Date.now() - days * 86400000) : new Date(0));
if (values.json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Funnel since ${report.since}\n`);
  for (const s of report.steps) console.log(`${s.step.padEnd(22)} ${String(s.count).padStart(7)}   ${s.ofPrevious === null ? "" : `${s.ofPrevious}% of previous, ${s.ofLanding}% of landing`}`);
  console.log("\nBy UTM source (landing views, bots created, landing -> bot)");
  for (const r of report.bySource) console.log(`${r.source.padEnd(22)} ${String(r.counts.landing_view).padStart(7)} ${String(r.counts.bot_created).padStart(7)}   ${r.landingToBot ?? "-"}%`);
  console.log("\nPricing intent (plan, source, clicks, visitors, pilot requests)");
  for (const r of report.intent) console.log(`${r.plan.padEnd(10)} ${r.source.padEnd(18)} ${String(r.clicks).padStart(6)} ${String(r.visitors).padStart(6)} ${String(r.pilotRequests).padStart(6)}`);
}
await closeSql();
