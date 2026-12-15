/**
 * The browser end-to-end gate (#163): prepares the e2e database, builds the app and runs the Playwright suite.
 * Used by the orchestrator's QA step (`npm run e2e:gate`); CI runs the same steps as separate workflow steps.
 * Exits non-zero on the first failing step. The database is separate from the unit-test one (slotflow_e2e).
 */
import { spawnSync } from "node:child_process";

const url = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/slotflow_e2e";
// E2E_EVIDENCE keeps a screenshot per test (and a trace of failures) in test-results/ for the orchestrator's PR evidence.
const env = { ...process.env, E2E_DATABASE_URL: url, DATABASE_URL: url, E2E_EVIDENCE: "1" };

const steps: [string, string[]][] = [
  ["migrate the e2e database", ["npm", "run", "db:migrate", "--", "--url", url]],
  ["build the app", ["npx", "next", "build"]],
  ["run the browser suite", ["npx", "playwright", "test", "--trace", "retain-on-failure"]],
];

for (const [label, [cmd, ...args]] of steps) {
  console.log(`\n== e2e gate: ${label}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", env, shell: process.platform === "win32" });
  if (r.status !== 0) {
    console.error(`\ne2e gate failed at: ${label}`);
    process.exit(r.status ?? 1);
  }
}
console.log("\ne2e gate passed");
