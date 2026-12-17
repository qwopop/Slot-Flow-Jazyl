#!/usr/bin/env node
// Lists every API route handler (src/app/api/**/route.ts) with the access guard it uses, and fails on a handler that has
// no recognised guard and is not on the reviewed public list (public-routes.json next to this folder).
// Read-only, Node only. Usage: node review-routes.mjs [--root <dir>] [--allowlist <file>]
// Exit 0 = every handler is guarded or reviewed, 1 = an unreviewed handler or a stale allowlist entry, 2 = bad usage.
// A textual check: it finds the guard's call or header in the handler, it does not prove the guard is correct.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name) => (args.indexOf(name) >= 0 ? args[args.indexOf(name) + 1] : undefined);
const here = dirname(fileURLToPath(import.meta.url));
const root = opt("--root") ?? join(here, "../../../..");
const allowFile = opt("--allowlist") ?? join(here, "../public-routes.json");
const apiDir = join(root, "src/app/api");
if (!existsSync(apiDir) || !existsSync(allowFile)) {
  console.error(`usage: node review-routes.mjs [--root <repo>] [--allowlist <json>]; not found: ${existsSync(apiDir) ? allowFile : apiDir}`);
  process.exit(2);
}

/** Guards in the order they are reported. Each pattern is the call or header the guard needs in the handler's code. */
const GUARDS = [
  ["owner token", /requireProject\(/],
  ["owner token or OAuth access token (MCP only)", /requireMcpProject\(/],
  ["webhook secret header", /x-telegram-bot-api-secret-token/],
  ["webhook signature", /x-viber-content-signature|x-hub-signature-256/],
  ["webhook verify token", /verifyMetaWebhook\(|verifyWebhook\(/],
  ["captcha", /verifyCaptcha\(/],
  ["secret token in the URL", /WHERE\s+\w*token\s*=\s*\$\{/],
];
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

function routeFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return routeFiles(p);
    return name === "route.ts" ? [p] : [];
  });
}

/** The code that runs for each exported method: its own body, or the whole file when it wraps a shared function. */
function handlers(src) {
  const parts = src.split(/(?=^export )/m);
  const out = [];
  for (const part of parts) {
    const m = part.match(/^export (?:async )?(?:function|const) (\w+)/);
    if (!m || !METHODS.includes(m[1])) continue;
    const wrapsShared = /^export const \w+ = \w+\(\w+\);/.test(part);
    out.push([m[1], wrapsShared ? src : part]);
  }
  return out;
}

const allow = JSON.parse(readFileSync(allowFile, "utf8"));
const seen = new Set();
const rows = [];
let unreviewed = 0;
for (const file of routeFiles(apiDir).sort()) {
  const route = "/" + relative(join(root, "src/app"), dirname(file)).split(sep).join("/");
  const src = readFileSync(file, "utf8");
  for (const [method, code] of handlers(src)) {
    const key = `${method} ${route}`;
    seen.add(key);
    const guards = GUARDS.filter(([, re]) => re.test(code)).map(([name]) => name);
    const limited = /rateLimit\(/.test(code) ? "yes" : "no";
    if (guards.length) rows.push([key, guards.join(" + "), limited]);
    else if (allow[key]) rows.push([key, `public (reviewed: ${allow[key]})`, limited]);
    else {
      rows.push([key, "UNREVIEWED: no guard found and not on the public list", limited]);
      unreviewed++;
    }
  }
}
const stale = Object.keys(allow).filter((k) => !k.startsWith("_") && !seen.has(k));

console.log("| Handler | Access | Rate limit in the route |\n|---|---|---|");
for (const [k, a, l] of rows) console.log(`| \`${k}\` | ${a} | ${l} |`);
console.log(`\n${rows.length} handlers, ${rows.length - unreviewed} guarded or reviewed, ${unreviewed} unreviewed.`);
for (const k of stale) console.log(`STALE allowlist entry: ${k} (no such handler; remove it from public-routes.json)`);
if (unreviewed) console.log("Review each UNREVIEWED handler (SKILL.md, steps 2-5), then add a guard or a reasoned public-routes.json entry.");
process.exit(unreviewed || stale.length ? 1 : 0);
