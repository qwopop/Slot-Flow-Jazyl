#!/usr/bin/env node
// Launcher for the load simulation (#54). Prints the Little's Law plan for the chosen tier, then runs k6.
//   node load-test/run.mjs --tier 10K --base https://dev.example.kz --ramp 300 --hold 600 [--no-browser] [--dry-run]
// Sharded over several machines (#344): every shard runs the same tier with its own k6 execution segment, e.g.
//   --segment 0:1/4 --segment-sequence 0,1/4,2/4,3/4,1   (k6 splits every arrival rate and VU count exactly)
import { parseArgs } from "node:util";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { buildPlan, DEFAULTS } from "./lib/plan.js";

const { values: a } = parseArgs({
  options: {
    tier: { type: "string", default: "1K" },
    base: { type: "string", default: "http://localhost:3000" },
    tenants: { type: "string", default: "load-test/.tenants.json" },
    ramp: { type: "string", default: String(DEFAULTS.rampUpSec) },
    hold: { type: "string", default: String(DEFAULTS.holdSec) },
    concurrency: { type: "string", default: String(DEFAULTS.concurrency) },
    "browser-share": { type: "string", default: String(DEFAULTS.browserShare) },
    "max-browser-vus": { type: "string", default: String(DEFAULTS.maxBrowserVus) },
    weights: { type: "string" }, // JSON, e.g. '{"visitor":0.5,"customer":0.3,"owner":0.1,"webhook":0.1}'
    "no-browser": { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    out: { type: "string", multiple: true }, // k6 --out, e.g. experimental-prometheus-rw or csv=raw.csv.gz
    segment: { type: "string" }, // k6 --execution-segment, e.g. 1/4:2/4
    "segment-sequence": { type: "string" }, // k6 --execution-segment-sequence, e.g. 0,1/4,2/4,3/4,1
    summary: { type: "string" }, // where k6 writes its end-of-run summary (default load-test/results-<tier>.json)
  },
});

const opts = {
  rampUpSec: Number(a.ramp),
  holdSec: Number(a.hold),
  concurrency: Number(a.concurrency),
  browserShare: a["no-browser"] ? 0 : Number(a["browser-share"]),
  maxBrowserVus: Number(a["max-browser-vus"]),
  weights: a.weights ? JSON.parse(a.weights) : null,
};
const plan = buildPlan(a.tier, opts);
console.log(JSON.stringify(plan, null, 2));
console.log(`\n${plan.tier}: ${plan.users} users, ${plan.concurrent} online at once -> ~${plan.targetRps} RPS, ${plan.protocolVus} protocol VUs (max) + ${plan.browserVus} browser VUs`);
if (a["dry-run"]) process.exit(0);

// k6 open() resolves relative paths against the script, so TENANTS is passed as an absolute path
const env = { ...process.env, BASE_URL: a.base, TIER: a.tier, TENANTS: resolve(a.tenants), RAMP_SEC: a.ramp, HOLD_SEC: a.hold, CONCURRENCY: a.concurrency,
  BROWSER_SHARE: a["browser-share"], MAX_BROWSER_VUS: a["max-browser-vus"], BROWSER: a["no-browser"] ? "false" : "true", K6_BROWSER_HEADLESS: "true" };
if (a.weights) env.WEIGHTS = a.weights;
const SEGMENT = /^(\d+(\.\d+)?|\d+\/\d+)(:(\d+(\.\d+)?|\d+\/\d+))?$/;
const SEQUENCE = /^(\d+(\.\d+)?|\d+\/\d+)(,(\d+(\.\d+)?|\d+\/\d+))+$/;
if (a.segment && !SEGMENT.test(a.segment)) throw new Error(`--segment "${a.segment}" is not a k6 execution segment such as 1/4:2/4`);
if (a["segment-sequence"] && !SEQUENCE.test(a["segment-sequence"])) throw new Error(`--segment-sequence "${a["segment-sequence"]}" is not a list such as 0,1/4,2/4,3/4,1`);
const args = ["run", "--summary-export", a.summary ?? `load-test/results-${plan.tier}.json`,
  ...(a.out ?? []).flatMap((o) => ["--out", o]),
  ...(a.segment ? ["--execution-segment", a.segment] : []),
  ...(a["segment-sequence"] ? ["--execution-segment-sequence", a["segment-sequence"]] : []),
  "load-test/k6/main.js"];
const r = spawnSync("k6", args, { stdio: "inherit", env });
process.exit(r.status ?? 1);
