#!/usr/bin/env node
// Merges the shards of a distributed run (#344) into one row per tier and prints the REPORT.md table.
//   node load-test/aggregate.mjs --dir results --tiers 25K,50K --ramp 300 --hold 600 [--monitor results/monitor.jsonl] [--out aggregate.json]
// Expects <dir>/<shard>/raw-<tier>.csv.gz as written by `k6 run --out csv=raw-<tier>.csv.gz` (load-test-external.yml).
import { parseArgs } from "node:util";
import { createReadStream, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { clusterPeaks, createTierAccumulator, isTruncatedGzip, splitCsv } from "./lib/aggregate.mjs";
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

/** Reads one shard's raw samples. Returns true if the file ends early (k6 was killed, e.g. a cancelled run, #55). */
async function readShard(acc, file) {
  const input = createReadStream(file).pipe(createGunzip());
  const lines = createInterface({ input, crlfDelay: Infinity });
  let idx = null;
  try {
    for await (const line of lines) {
      if (!line) continue;
      const f = splitCsv(line);
      if (!idx) { idx = Object.fromEntries(f.map((name, i) => [name, i])); continue; }
      // the last line of a cut-short file can be partial: skip a row whose columns are missing
      if (f.length < Object.keys(idx).length) continue;
      acc.row({ metric: f[idx.metric_name], ts: Number(f[idx.timestamp]), value: Number(f[idx.metric_value]), scenario: f[idx.scenario], status: f[idx.status], expected: f[idx.expected_response] });
    }
  } catch (err) {
    if (!isTruncatedGzip(err)) throw err;
    return true;
  }
  return false;
}

const monitor = a.monitor && existsSync(a.monitor)
  ? readFileSync(a.monitor, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } })
  : [];
const shardDirs = readdirSync(a.dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const results = {};
for (const tier of a.tiers.split(",").map((t) => t.trim()).filter(Boolean)) {
  const acc = createTierAccumulator();
  let found = 0;
  const cutShort = [];
  for (const shard of shardDirs) {
    const file = join(a.dir, shard, `raw-${tier}.csv.gz`);
    if (!existsSync(file)) continue;
    acc.shard(shard);
    if (await readShard(acc, file)) cutShort.push(shard);
    found++;
  }
  if (!found) { results[tier] = { missing: true }; continue; }
  const r = acc.result({ rampSec, holdSec });
  const plan = buildPlan(tier, { rampUpSec: rampSec, holdSec, concurrency: Number(a.concurrency) });
  results[tier] = { plan: { concurrent: plan.concurrent, targetRps: plan.targetRps, protocolVus: plan.protocolVus }, ...r, cutShort, cluster: clusterPeaks(monitor, r.holdFrom - rampSec, r.holdTo) };
}

const ms = (v) => (v === null || v === undefined ? "-" : `${Math.round(v).toLocaleString("en-US")}`);
console.log("| Tier | Online (plan) | Shards | VUs peak / max | Target RPS | RPS hold / peak 60 s | Requests | API p50 / p95 / p99 ms | Errors | LCP p75 / p95 ms | FCP p95 ms | Dropped | Web / worker replicas (pending pods) | DB conn | DB CPU m | Prod probe worst |");
console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const [tier, r] of Object.entries(results)) {
  if (r.missing) { console.log(`| ${tier} | | | | | | | | | | | | | | | no shard result |`); continue; }
  const c = r.cluster;
  console.log(`| ${tier} | ${r.plan.concurrent} | ${r.shards} (skew ${r.startSkewSec} s) | ${r.vusPeak} / ${r.vusMax} | ${r.plan.targetRps} | ${r.rpsHold} / ${r.rpsPeak60s} | ${r.requests.toLocaleString("en-US")} | ${ms(r.http.p50)} / ${ms(r.http.p95)} / ${ms(r.http.p99)} | ${r.errorRate} % | ${ms(r.lcp.p75)} / ${ms(r.lcp.p95)} | ${ms(r.fcp.p95)} | ${r.droppedIterations} | ${c.webReplicasPeak} / ${c.workerReplicasPeak} (${c.pendingPodsPeak} pending) | ${c.dbConnectionsPeak} | ${c.dbCpuPeakM} | ${c.prodProbeWorstSec} s, ${c.prodProbeFailures} failed${r.cutShort.length ? ` · **partial**: ${r.cutShort.length} shard file(s) cut short` : ""} |`);
}
if (a.out) writeFileSync(a.out, JSON.stringify(results, null, 2));
