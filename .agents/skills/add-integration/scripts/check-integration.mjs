#!/usr/bin/env node
// Checks that an integration has every part the add-integration skill lists.
// Read-only, Node only.
// Usage: node check-integration.mjs <name> [--root <dir>] [--job x.sync] [--panel XPanel] [--queue queueXSync] [--dict key] [--errors prefix]
// <name> is the module file name (airtable, google-sheets); the overrides are for integrations whose
// job type, panel, queue function or dictionary key differ from it (google-sheets: sheets.sync, SheetsPanel, ...).
// Exit 0 = all parts present, 1 = something missing (each item is printed), 2 = bad usage.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const flags = new Set(["--root", "--job", "--panel", "--queue", "--dict", "--errors"]);
const name = args.find((a, i) => !a.startsWith("--") && !flags.has(args[i - 1]));
if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error("usage: node check-integration.mjs <module name, e.g. airtable> [--root <dir>] [--job x.sync] [--panel XPanel] [--queue queueXSync] [--dict key] [--errors prefix]");
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
const root = opt("--root") ?? join(here, "../../../..");
const pascal = name.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
const job = opt("--job") ?? `${name}.sync`;
const panel = opt("--panel") ?? `${pascal}Panel`;
const queue = opt("--queue") ?? `queue${pascal}Sync`;
const dict = opt("--dict") ?? name;
const errors = opt("--errors") ?? dict; // amoCRM: panel block "amocrm", error codes "amo_*"
const table = name.replace(/-/g, "_");

const read = (rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), "utf8") : null);
const missing = [];
const ok = [];
const need = (good, label, hint) => (good ? ok : missing).push(good ? label : `${label} -> ${hint}`);

// 1. migration creating the integration's table; every table it creates needs a PURPOSES line
const dir = join(root, "db/migrations");
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort() : [];
const migration = files.find((f) => new RegExp(`CREATE TABLE (IF NOT EXISTS )?${table}\\b`).test(read(`db/migrations/${f}`)));
need(Boolean(migration), "migration", `a forward-only file in db/migrations/ with CREATE TABLE ${table}`);
const tables = migration ? [...read(`db/migrations/${migration}`).matchAll(/CREATE TABLE (?:IF NOT EXISTS )?([a-z0-9_]+)/g)].map((m) => m[1]) : [table];
const purposes = read("scripts/lib/data-model.ts") ?? "";
for (const t of tables) need(new RegExp(`^\\s*${t}:\\s*"`, "m").test(purposes), `PURPOSES ${t}`, `add a line for "${t}" to PURPOSES in scripts/lib/data-model.ts before npm run docs:data-model`);

// 2. module, job type, worker case, hook
need(existsSync(join(root, `src/server/integrations/${name}.ts`)), "module file", `src/server/integrations/${name}.ts`);
need(new RegExp(`"${job.replace(".", "\\.")}"`).test(read("src/server/queue.ts") ?? ""), "job type", `add "${job}" to JobType in src/server/queue.ts`);
need(new RegExp(`case "${job.replace(".", "\\.")}"`).test(read("src/worker/run.ts") ?? ""), "worker case", `add case "${job}" (and its import) in src/worker/run.ts`);
need(new RegExp(`\\b${queue}\\(`).test(read("src/server/integrations/index.ts") ?? ""), "leadChanged hook", `call ${queue} from leadChanged in src/server/integrations/index.ts`);

// 3. admin routes
const admin = read("src/server/admin-api.ts") ?? "";
const has = (route) => admin.includes(`"${route} integrations/${name}`) && new RegExp(`"${route} integrations/${name}"`).test(admin);
const connect = has("POST") || admin.includes(`"POST integrations/${name}/connect"`);
const routes = [has("GET") ? null : `"GET integrations/${name}"`, connect ? null : `"POST integrations/${name}" (or ".../connect")`, has("DELETE") ? null : `"DELETE integrations/${name}"`].filter(Boolean);
need(routes.length === 0, "admin routes", `add ${routes.join(", ")} to src/server/admin-api.ts`);

// 4. dashboard panel and its rendering
const tab = read("src/components/dashboard/IntegrationsTab.tsx") ?? "";
need(tab.includes(`function ${panel}(`) && tab.includes(`<${panel} />`), "dashboard panel", `define and render ${panel} in src/components/dashboard/IntegrationsTab.tsx`);

// 5. strings in all three languages: a panel block and at least one error code
for (const lang of ["en", "kk", "ru"]) {
  const src = read(`src/i18n/dictionaries/${lang}.ts`) ?? "";
  const hasBlock = new RegExp(`\\b${dict}:\\s*\\{`).test(src);
  const hasError = new RegExp(`\\b${errors}_[a-z_]+:\\s*"`).test(src);
  need(hasBlock && hasError, `strings ${lang}`, `${lang}.ts needs a "${dict}: {" panel block and "${errors}_*" error codes`);
}

// 6. contract, test, changelog
const spec = read("docs/specs/openapi.yaml") ?? "";
need(new RegExp(`^ {2}/api/admin/integrations/${name}:`, "m").test(spec), "openapi", `add /api/admin/integrations/${name} (and /check, /resync) to docs/specs/openapi.yaml, then npm run api:types`);
const tests = existsSync(join(root, "tests")) ? readdirSync(join(root, "tests")) : [];
need(tests.includes(`${name}.test.ts`), "test file", `tests/${name}.test.ts`);
need(new RegExp(name.replace(/-/g, "[ -]"), "i").test(read("CHANGELOG.md") ?? ""), "CHANGELOG.md", `add a line about ${name} to CHANGELOG.md`);

for (const line of ok) console.log(`ok       ${line}`);
for (const line of missing) console.log(`MISSING  ${line}`);
console.log("\nNot checked by this script: that credentials are encrypted, that connect proves them before saving, and that tests use fakes. Review those by hand, then run ship-check.");
console.log(missing.length ? `\n${name}: ${missing.length} item(s) missing` : `\n${name}: all ${ok.length} checked items are present`);
process.exit(missing.length ? 1 : 0);
