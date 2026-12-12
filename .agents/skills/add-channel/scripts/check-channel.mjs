#!/usr/bin/env node
// Checks that a messenger channel type is wired into every place the add-channel skill lists.
// Read-only, Node only. Usage: node check-channel.mjs <type> [--root <dir>] [--test <test file name without .test.ts>]
// --test is for channels whose tests live in a shared file (instagram and messenger: meta-messaging).
// Exit 0 = all wired, 1 = something missing (each item is printed), 2 = bad usage.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const rootAt = args.indexOf("--root");
const here = dirname(fileURLToPath(import.meta.url));
const root = rootAt >= 0 ? args[rootAt + 1] : join(here, "../../../..");
const testAt = args.indexOf("--test");
const testName = testAt >= 0 ? args[testAt + 1] : undefined;
const type = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--root" && args[i - 1] !== "--test");
if (!type || !/^[a-z][a-z0-9_]*$/.test(type)) {
  console.error("usage: node check-channel.mjs <channel_type, e.g. viber> [--root <dir>] [--test <name>]");
  process.exit(2);
}

const read = (rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), "utf8") : null);
const missing = [];
const ok = [];
const need = (good, name, hint) => (good ? ok : missing).push(good ? name : `${name} -> ${hint}`);
const key = new RegExp(`(^|[\\s{,])${type}\\s*:`);

/** Text of a `const NAME ... = { ... };` object, or null when the file or constant is absent. */
function objectOf(rel, name) {
  const src = read(rel);
  const at = src ? src.indexOf(`const ${name}`) : -1;
  if (at < 0) return null;
  const end = src.indexOf("};", at);
  return src.slice(at, end < 0 ? undefined : end);
}

// 1. the union type
const types = read("src/server/channels/types.ts") ?? "";
need(new RegExp(`export type ChannelType = [^;]*"${type}"`).test(types), "ChannelType", `add "${type}" to ChannelType in src/server/channels/types.ts`);

// 2. the newest migration that re-creates channels_type_check must list the type
const dir = join(root, "db/migrations");
const migrations = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort() : [];
const latest = migrations.filter((f) => /channels_type_check/.test(read(`db/migrations/${f}`))).pop();
need(Boolean(latest) && read(`db/migrations/${latest}`).includes(`'${type}'`), "channels_type_check", `the newest migration that re-creates channels_type_check (${latest ?? "none found"}) must list '${type}'; add a forward-only migration`);

// 3. the four label maps
for (const [rel, name] of [
  ["src/server/engine/booking.ts", "CHANNEL_NAMES"],
  ["src/server/integrations/google-sheets.ts", "CHANNEL_LABELS"],
  ["src/components/dashboard/BookingsTab.tsx", "CHANNELS"],
  ["src/components/dashboard/DialogsTab.tsx", "CHANNEL_NAMES"],
]) {
  const obj = objectOf(rel, name);
  need(obj !== null && key.test(obj), `label map ${name} in ${rel.split("/").pop().replace(/\.tsx?$/, "")}`, `add ${type}: "<Display name>" to ${name} in ${rel}`);
}

// 4. the adapter is registered
const index = read("src/server/channels/index.ts") ?? "";
const adapterFor = index.slice(Math.max(0, index.indexOf("function adapterFor")));
need(new RegExp(`type === "${type}"`).test(adapterFor), "adapterFor", `register the adapter in adapterFor in src/server/channels/index.ts`);

// 5. contract and architecture
const spec = (read("docs/specs/openapi.yaml") ?? "").split("\n");
need(spec.some((l) => /^ {2}\/api\//.test(l) && l.includes(type.replace(/_/g, "-"))), "openapi", `add the webhook route (/api/${type.replace(/_/g, "-")}/...) to docs/specs/openapi.yaml, then npm run api:types`);
need(new RegExp(type.replace(/_/g, "[ _-]"), "i").test(read("docs/specs/ARCHITECTURE.md") ?? ""), "ARCHITECTURE.md", "name the channel in the channel table and diagram of docs/specs/ARCHITECTURE.md");

// 6. a test file for it
const tests = existsSync(join(root, "tests")) ? readdirSync(join(root, "tests")) : [];
const wanted = testName ?? type.replace(/_/g, "-");
need(tests.some((f) => f.endsWith(".test.ts") && f.includes(wanted)), "test file", `write tests/${wanted}.test.ts (fake client, bad signature, duplicate delivery, encrypted credentials)`);

for (const line of ok) console.log(`ok       ${line}`);
for (const line of missing) console.log(`MISSING  ${line}`);
console.log(`\nNot checked by this script: WINDOWED_CHANNELS in engine/followups.ts (only if the platform limits replies to a time window), the dashboard card strings in en/kk/ru, and the admin routes. Do those by hand, then run ship-check.`);
console.log(missing.length ? `\n${type}: ${missing.length} item(s) missing` : `\n${type}: all ${ok.length} checked items are wired`);
process.exit(missing.length ? 1 : 0);
