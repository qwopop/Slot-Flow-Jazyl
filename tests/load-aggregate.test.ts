import { describe, expect, it } from "vitest";
import { clusterPeaks, createTierAccumulator, percentile, splitCsv } from "../load-test/lib/aggregate.mjs";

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
});
