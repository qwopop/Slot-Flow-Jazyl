#!/usr/bin/env node
// Merges the shards of a distributed run (#344) into one row per tier and prints the REPORT.md table.
//   node load-test/aggregate.mjs --dir results --tiers 25K,50K --ramp 300 --hold 600 [--monitor results/monitor.jsonl] [--out aggregate.json]
// Expects <dir>/<shard>/raw-<tier>.csv.gz as written by `k6 run --out csv=raw-<tier>.csv.gz` (load-test-external.yml).
import { parseArgs } from "node:util";
import { createReadStream, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { clusterPeaks, createTierAccumulator, splitCsv } from "./lib/aggregate.mjs";
import { buildPlan } from "./lib/plan.js";

const { values: a } = parseArgs({
  options: {
    dir: { type: "string", default: "results" },
    tiers: { type: "string", default: "25K" },
    ramp: { type: "string", default: "300" },
    hold: { type: "string", default: "600" },
    concurrency: { type: "string", default: "0.05" },
    monitor: { type: "string" },
    out: { type: "string" },
  },
});
const rampSec = Number(a.ramp);
const holdSec = Number(a.hold);

async function readShard(acc, file) {
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  let idx = null;
  for await (const line of lines) {
    if (!line) continue;
    const f = splitCsv(line);
    if (!idx) { idx = Object.fromEntries(f.map((name, i) => [name, i])); continue; }
    acc.row({ metric: f[idx.metric_name], ts: Number(f[idx.timestamp]), value: Number(f[idx.metric_value]), scenario: f[idx.scenario], status: f[idx.status], expected: f[idx.expected_response] });
  }
}

const monitor = a.monitor && existsSync(a.monitor)
  ? readFileSync(a.monitor, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } })
  : [];
const shardDirs = readdirSync(a.dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const results = {};
for (const tier of a.tiers.split(",").map((t) => t.trim()).filter(Boolean)) {
  const acc = createTierAccumulator();
  let found = 0;
  const truncated = [];
  for (const shard of shardDirs) {
    const file = join(a.dir, shard, `raw-${tier}.csv.gz`);
    if (!existsSync(file)) continue;
    acc.shard(shard);
    // A cancelled run leaves the tier that was running cut off mid-write (#354): keep the samples read so far.
    try { await readShard(acc, file); } catch (e) { truncated.push(`${shard}: ${e instanceof Error ? e.message : e}`); }
    found++;
  }
  if (!found) { results[tier] = { missing: true }; continue; }
  const r = acc.result({ rampSec, holdSec });
  const plan = buildPlan(tier, { rampUpSec: rampSec, holdSec, concurrency: Number(a.concurrency) });
  if (truncated.length) console.error(`${tier}: partial, ${truncated.length} shard file(s) cut off (${truncated.join("; ")})`);
  results[tier] = { partial: truncated.length > 0, plan: { concurrent: plan.concurrent, targetRps: plan.targetRps, protocolVus: plan.protocolVus }, ...r, cluster: clusterPeaks(monitor, r.holdFrom - rampSec, r.holdTo) };
}

const ms = (v) => (v === null || v === undefined ? "-" : `${Math.round(v).toLocaleString("en-US")}`);
console.log("| Tier | Online (plan) | Shards | VUs peak / max | Target RPS | RPS hold / peak 60 s | Requests | API p50 / p95 / p99 ms | Errors | LCP p75 / p95 ms | FCP p95 ms | Dropped | Web / worker replicas (pending pods) | DB conn | DB CPU m | Prod probe worst |");
console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const [tier, r] of Object.entries(results)) {
  if (r.missing) { console.log(`| ${tier} | | | | | | | | | | | | | | | no shard result |`); continue; }
  const c = r.cluster;
  console.log(`| ${tier}${r.partial ? " (partial: run cancelled)" : ""} | ${r.plan.concurrent} | ${r.shards} (skew ${r.startSkewSec} s) | ${r.vusPeak} / ${r.vusMax} | ${r.plan.targetRps} | ${r.rpsHold} / ${r.rpsPeak60s} | ${r.requests.toLocaleString("en-US")} | ${ms(r.http.p50)} / ${ms(r.http.p95)} / ${ms(r.http.p99)} | ${r.errorRate} % | ${ms(r.lcp.p75)} / ${ms(r.lcp.p95)} | ${ms(r.fcp.p95)} | ${r.droppedIterations} | ${c.webReplicasPeak} / ${c.workerReplicasPeak} (${c.pendingPodsPeak} pending) | ${c.dbConnectionsPeak} | ${c.dbCpuPeakM} | ${c.prodProbeWorstSec} s, ${c.prodProbeFailures} failed |`);
}
if (a.out) writeFileSync(a.out, JSON.stringify(results, null, 2));
