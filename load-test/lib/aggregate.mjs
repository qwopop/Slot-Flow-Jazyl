// Merges the raw k6 samples of several generator shards into one tier result (#344).
// Percentiles of a sharded run cannot be averaged from each shard's summary, so every shard writes its raw samples
// (`k6 run --out csv=raw.csv.gz`) and this module computes the exact numbers over all of them.
// Plain ES module with no dependencies: the CLI (load-test/aggregate.mjs) and the unit tests import the same code.

/** Nearest-rank percentile of an ascending-sorted array (p in 0..100). Empty input gives null. */
export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

/** True for the zlib error a gzip file gives when it ends early (k6 killed before it closed its csv output). */
export function isTruncatedGzip(err) {
  return err instanceof Error && (/** @type {{code?: string}} */ (err).code === "Z_BUF_ERROR" || err.message === "unexpected end of file");
}

/** Splits one CSV line as Go's encoding/csv writes it (k6's csv output): quoted fields may hold commas and "". */
export function splitCsv(line) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const TREND = ["http_req_duration", "browser_web_vital_lcp", "browser_web_vital_fcp", "browser_web_vital_inp", "browser_http_req_duration"];

/** Accumulates the samples of every shard of one tier. Feed it with `shard(name)` then `row(...)` per CSV line. */
export function createTierAccumulator() {
  const trends = Object.fromEntries(TREND.map((m) => [m, []]));
  const byScenario = {}; // http_req_duration per scenario (persona)
  const perSecond = new Map(); // unix second -> requests
  const statuses = {}; // unexpected responses by status code
  const shards = {}; // per shard: first and last sample, peak VUs, maxVUs
  let failed = 0, failedCount = 0, checksPassed = 0, checksCount = 0, dropped = 0, requests = 0;
  let current = null;

  return {
    shard(name) {
      current = shards[name] ??= { first: Infinity, last: -Infinity, vusPeak: 0, vusMax: 0, requests: 0 };
    },
    /** @param {{metric: string, ts: number, value: number, scenario?: string, status?: string, expected?: string}} s */
    row(s) {
      if (!current) throw new Error("call shard(name) before row()");
      if (!Number.isFinite(s.value) || !Number.isFinite(s.ts)) return;
      current.first = Math.min(current.first, s.ts);
      current.last = Math.max(current.last, s.ts);
      if (s.metric in trends) trends[s.metric].push(s.value);
      switch (s.metric) {
        case "http_req_duration":
          (byScenario[s.scenario || "?"] ??= []).push(s.value);
          break;
        case "http_reqs":
          requests += 1;
          current.requests += 1;
          perSecond.set(s.ts, (perSecond.get(s.ts) ?? 0) + 1);
          if (s.expected === "false") statuses[s.status || "none"] = (statuses[s.status || "none"] ?? 0) + 1;
          break;
        case "http_req_failed": failed += s.value; failedCount += 1; break;
        case "checks": checksPassed += s.value; checksCount += 1; break;
        case "dropped_iterations": dropped += s.value; break;
        case "vus": current.vusPeak = Math.max(current.vusPeak, s.value); break;
        case "vus_max": current.vusMax = Math.max(current.vusMax, s.value); break;
      }
    },
    /** @param {{rampSec: number, holdSec: number}} window */
    result({ rampSec, holdSec }) {
      const list = Object.values(shards);
      const start = Math.min(...list.map((s) => s.first));
      const end = Math.max(...list.map((s) => s.last));
      const holdFrom = start + rampSec;
      const holdTo = holdFrom + holdSec;
      let holdRequests = 0;
      let peak = 0;
      for (const [ts, n] of perSecond) {
        if (ts >= holdFrom && ts < holdTo) holdRequests += n;
      }
      // peak RPS over any 60 s window, so one-second bursts do not read as throughput
      const seconds = [...perSecond.keys()].sort((a, b) => a - b);
      for (let i = 0, j = 0, sum = 0; j < seconds.length; j++) {
        sum += perSecond.get(seconds[j]);
        while (seconds[j] - seconds[i] >= 60) sum -= perSecond.get(seconds[i++]);
        peak = Math.max(peak, sum / 60);
      }
      const stats = (values) => {
        const sorted = Float64Array.from(values).sort();
        return { count: sorted.length, p50: round(percentile(sorted, 50)), p75: round(percentile(sorted, 75)), p95: round(percentile(sorted, 95)), p99: round(percentile(sorted, 99)), max: round(sorted.length ? sorted[sorted.length - 1] : null) };
      };
      return {
        shards: list.length,
        startSkewSec: list.length ? Math.max(...list.map((s) => s.first)) - start : 0,
        start, end, holdFrom, holdTo,
        requests,
        rpsWholeRun: round(requests / Math.max(1, end - start + 1), 1),
        rpsHold: round(holdRequests / Math.max(1, holdSec), 1),
        rpsPeak60s: round(peak, 1),
        errorRate: failedCount ? round((100 * failed) / failedCount, 2) : null,
        checksPassedPct: checksCount ? round((100 * checksPassed) / checksCount, 2) : null,
        unexpectedByStatus: statuses,
        droppedIterations: dropped,
        vusPeak: list.reduce((a, s) => a + s.vusPeak, 0),
        vusMax: list.reduce((a, s) => a + s.vusMax, 0),
        http: stats(trends.http_req_duration),
        byScenario: Object.fromEntries(Object.entries(byScenario).map(([k, v]) => [k, stats(v)])),
        lcp: stats(trends.browser_web_vital_lcp),
        fcp: stats(trends.browser_web_vital_fcp),
        inp: stats(trends.browser_web_vital_inp),
        browserHttp: stats(trends.browser_http_req_duration),
      };
    },
  };
}

/**
 * Peaks of the cluster samples (monitor job, one JSON object per minute) inside a time window.
 * @param {Array<{ts: number, hpa?: Record<string, number>, dbConnections?: number, pods?: Array<{name: string, cpuM: number, memMi: number}>, prod?: {code: string, seconds: number}}>} samples
 */
export function clusterPeaks(samples, from, to) {
  const inWindow = samples.filter((s) => s.ts >= from && s.ts <= to);
  const peak = (f) => inWindow.reduce((m, s) => Math.max(m, f(s) ?? 0), 0);
  const podSum = (s, re) => (s.pods ?? []).filter((p) => re.test(p.name)).reduce((a, p) => a + p.cpuM, 0);
  const replicas = (s, part) => Object.entries(s.hpa ?? {}).filter(([k]) => k.includes(part)).reduce((a, [, v]) => a + v, 0);
  return {
    samples: inWindow.length,
    webReplicasPeak: peak((s) => replicas(s, "web")),
    workerReplicasPeak: peak((s) => replicas(s, "worker")),
    dbConnectionsPeak: peak((s) => s.dbConnections),
    pendingPodsPeak: peak((s) => s.pendingPods),
    dbCpuPeakM: peak((s) => podSum(s, /-db-\d+$/)), // the CloudNativePG instance, not the pooler
    webCpuPeakM: peak((s) => podSum(s, /-web-/)),
    workerCpuPeakM: peak((s) => podSum(s, /-worker-/)),
    prodProbeWorstSec: round(peak((s) => s.prod?.seconds), 2),
    prodProbeFailures: inWindow.filter((s) => s.prod && s.prod.code !== "200").length,
  };
}

function round(n, digits = 1) {
  if (n === null || n === undefined) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
