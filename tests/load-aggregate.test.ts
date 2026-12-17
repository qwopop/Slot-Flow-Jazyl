import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { clusterPeaks, createTierAccumulator, isTruncatedGzip, percentile, splitCsv } from "../load-test/lib/aggregate.mjs";

describe("distributed load-test aggregation (#344)", () => {
  it("takes the nearest-rank percentile", () => {
    const sorted = Float64Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(sorted, 50)).toBe(50);
    expect(percentile(sorted, 95)).toBe(95);
    expect(percentile(sorted, 99)).toBe(99);
    expect(percentile(sorted, 100)).toBe(100);
    expect(percentile([], 95)).toBeNull();
  });

  it("splits k6 csv lines with quoted commas and quotes", () => {
    expect(splitCsv('http_reqs,1700000000,1,,,,true,::visitor,GET,"https://x/a?q=1,2",HTTP/1.1,visitor,,200')).toEqual(
      ["http_reqs", "1700000000", "1", "", "", "", "true", "::visitor", "GET", "https://x/a?q=1,2", "HTTP/1.1", "visitor", "", "200"]);
    expect(splitCsv('a,"say ""hi""",b')).toEqual(["a", 'say "hi"', "b"]);
  });

  it("merges shards exactly instead of averaging their percentiles", () => {
    const acc = createTierAccumulator();
    // shard A: 90 fast requests; shard B: 10 slow ones. Averaging the shards' p95 would give (10 + 500) / 2 = 255.
    acc.shard("a");
    for (let i = 0; i < 90; i++) {
      acc.row({ metric: "http_reqs", ts: 1000 + (i % 60), value: 1, expected: "true", status: "200" });
      acc.row({ metric: "http_req_duration", ts: 1000 + (i % 60), value: 10, scenario: "visitor" });
      acc.row({ metric: "http_req_failed", ts: 1000, value: 0 });
    }
    acc.row({ metric: "vus", ts: 1000, value: 40 });
    acc.row({ metric: "vus_max", ts: 1000, value: 60 });
    acc.shard("b");
    for (let i = 0; i < 10; i++) {
      acc.row({ metric: "http_reqs", ts: 1002 + i, value: 1, expected: i < 2 ? "false" : "true", status: i < 2 ? "503" : "200" });
      acc.row({ metric: "http_req_duration", ts: 1002 + i, value: 500, scenario: "owner" });
      acc.row({ metric: "http_req_failed", ts: 1002, value: i < 2 ? 1 : 0 });
    }
    acc.row({ metric: "vus", ts: 1002, value: 30 });
    acc.row({ metric: "vus_max", ts: 1002, value: 60 });
    acc.row({ metric: "dropped_iterations", ts: 1005, value: 3 });
    const r = acc.result({ rampSec: 0, holdSec: 60 });
    expect(r.shards).toBe(2);
    expect(r.startSkewSec).toBe(2);
    expect(r.requests).toBe(100);
    expect(r.http.p50).toBe(10);
    expect(r.http.p95).toBe(500); // 10 % of all requests are slow, so p95 is slow
    expect(r.byScenario.visitor.p95).toBe(10);
    expect(r.errorRate).toBe(2);
    expect(r.unexpectedByStatus).toEqual({ "503": 2 });
    expect(r.droppedIterations).toBe(3);
    expect(r.vusPeak).toBe(70);
    expect(r.vusMax).toBe(120);
    expect(r.rpsHold).toBeCloseTo(100 / 60, 1);
  });

  it("reads cluster peaks only inside the tier window", () => {
    const samples = [
      { ts: 50, hpa: { "slotflow-web": 6, "slotflow-worker": 4 }, dbConnections: 90 }, // before the window
      { ts: 100, hpa: { "slotflow-web": 2, "slotflow-worker": 1 }, dbConnections: 20, pods: [{ name: "slotflow-db-1", cpuM: 300, memMi: 200 }, { name: "slotflow-db-pooler-rw-x", cpuM: 900, memMi: 10 }], prod: { code: "200", seconds: 0.2 } },
      { ts: 160, hpa: { "slotflow-web": 4, "slotflow-worker": 2 }, dbConnections: 25, pendingPods: 2, pods: [{ name: "slotflow-web-abc", cpuM: 700, memMi: 300 }], prod: { code: "502", seconds: 1.5 } },
    ];
    const c = clusterPeaks(samples, 100, 200);
    expect(c.samples).toBe(2);
    expect(c.webReplicasPeak).toBe(4);
    expect(c.workerReplicasPeak).toBe(2);
    expect(c.dbConnectionsPeak).toBe(25);
    expect(c.pendingPodsPeak).toBe(2);
    expect(c.dbCpuPeakM).toBe(300); // the database instance, not the pooler
    expect(c.webCpuPeakM).toBe(700);
    expect(c.prodProbeWorstSec).toBe(1.5);
    expect(c.prodProbeFailures).toBe(1);
  });

  it("merges a tier whose shard file was cut short by a cancelled run (#55)", () => {
    // run 50068725427 was cancelled in the 50K slot; its raw-50K.csv.gz files ended mid-stream and the merge job failed
    const dir = mkdtempSync(join(tmpdir(), "agg-"));
    try {
      const header = "metric_name,timestamp,metric_value,check,error,error_code,expected_response,group,method,name,proto,scenario,service,status\n";
      const rows = Array.from({ length: 2000 }, (_, i) =>
        `http_reqs,${1000 + (i % 100)},1,,,,true,,GET,https://x/,HTTP/1.1,visitor,,200\nhttp_req_duration,${1000 + (i % 100)},${10 + (i % 7)},,,,true,,GET,https://x/,HTTP/1.1,visitor,,200\nhttp_req_failed,${1000 + (i % 100)},0,,,,true,,GET,https://x/,HTTP/1.1,visitor,,200\n`).join("");
      const full = gzipSync(Buffer.from(header + rows));
      mkdirSync(join(dir, "shard-0"));
      mkdirSync(join(dir, "shard-1"));
      writeFileSync(join(dir, "shard-0", "raw-50K.csv.gz"), full);
      writeFileSync(join(dir, "shard-1", "raw-50K.csv.gz"), full.subarray(0, Math.floor(full.length / 2)));
      const out = join(dir, "aggregate.json");
      const table = execFileSync(process.execPath, ["load-test/aggregate.mjs", "--dir", dir, "--tiers", "50K", "--ramp", "30", "--hold", "60", "--out", out], { encoding: "utf8" });
      expect(table).toContain("**partial**: 1 shard file(s) cut short");
      const merged = JSON.parse(readFileSync(out, "utf8"));
      expect(merged["50K"].cutShort).toEqual(["shard-1"]);
      expect(merged["50K"].requests).toBeGreaterThan(2000); // all of shard 0 plus what shard 1 had written
      expect(merged["50K"].requests).toBeLessThan(4000);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("tells a cut-short gzip apart from other read errors", () => {
    expect(isTruncatedGzip(Object.assign(new Error("unexpected end of file"), { code: "Z_BUF_ERROR" }))).toBe(true);
    expect(isTruncatedGzip(Object.assign(new Error("incorrect header check"), { code: "Z_DATA_ERROR" }))).toBe(false);
    expect(isTruncatedGzip("unexpected end of file")).toBe(false);
  });
});
