export function percentile(sorted: ArrayLike<number>, p: number): number | null;
export function splitCsv(line: string): string[];
export function isTruncatedGzip(err: unknown): boolean;
export interface TrendStats { count: number; p50: number | null; p75: number | null; p95: number | null; p99: number | null; max: number | null }
export interface Sample { metric: string; ts: number; value: number; scenario?: string; status?: string; expected?: string }
export interface TierResult {
  shards: number;
  startSkewSec: number;
  start: number;
  end: number;
  holdFrom: number;
  holdTo: number;
  requests: number;
  rpsWholeRun: number | null;
  rpsHold: number | null;
  rpsPeak60s: number | null;
  errorRate: number | null;
  checksPassedPct: number | null;
  unexpectedByStatus: Record<string, number>;
  droppedIterations: number;
  vusPeak: number;
  vusMax: number;
  http: TrendStats;
  byScenario: Record<string, TrendStats>;
  lcp: TrendStats;
  fcp: TrendStats;
  inp: TrendStats;
  browserHttp: TrendStats;
}
export function createTierAccumulator(): {
  shard(name: string): void;
  row(s: Sample): void;
  result(window: { rampSec: number; holdSec: number }): TierResult;
};
export interface MonitorSample {
  ts: number;
  hpa?: Record<string, number>;
  dbConnections?: number;
  pendingPods?: number;
  pods?: Array<{ name: string; cpuM: number; memMi: number }>;
  prod?: { code: string; seconds: number };
}
export function clusterPeaks(samples: MonitorSample[], from: number, to: number): {
  samples: number;
  webReplicasPeak: number;
  workerReplicasPeak: number;
  dbConnectionsPeak: number;
  pendingPodsPeak: number;
  dbCpuPeakM: number;
  webCpuPeakM: number;
  workerCpuPeakM: number;
  prodProbeWorstSec: number | null;
  prodProbeFailures: number;
};
