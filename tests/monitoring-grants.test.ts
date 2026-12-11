import { describe, expect, it } from "vitest";
import { sql } from "@/server/db";

// The exact queries from infra/k8s/platform/database/*.yaml (slotflow-queue-metrics), run as pg_monitor (#89).
const QUEUE = `SELECT
  (SELECT count(*) FROM jobs WHERE status = 'pending' AND run_at <= now()) AS due,
  (SELECT count(*) FROM jobs WHERE status = 'running') AS running,
  (SELECT COALESCE(EXTRACT(EPOCH FROM now() - min(run_at)), 0) FROM jobs WHERE status = 'pending' AND run_at <= now()) AS oldest_due_seconds,
  (SELECT count(*) FROM jobs WHERE status = 'failed' AND created_at > now() - interval '1 hour') AS failed_last_hour`;
const WORKER = `SELECT COALESCE((SELECT EXTRACT(EPOCH FROM now() - beat_at) FROM heartbeats WHERE name = 'worker'), 1e9) AS heartbeat_age_seconds`;

async function asMonitor<T>(fn: (tx: typeof sql) => Promise<T>): Promise<T> {
  // A transaction-local SET ROLE: the test database user is a superuser, pg_monitor is what the exporter really has.
  return (await sql.begin(async (tx) => {
    await tx`SET LOCAL ROLE pg_monitor`;
    return fn(tx as unknown as typeof sql);
  })) as T;
}

describe("metrics exporter can read the queue (#89)", () => {
  it("pg_monitor runs the queue and heartbeat queries", async () => {
    const [q] = await asMonitor((tx) => tx.unsafe(QUEUE));
    expect(Object.keys(q)).toEqual(["due", "running", "oldest_due_seconds", "failed_last_hour"]);
    const [w] = await asMonitor((tx) => tx.unsafe(WORKER));
    expect(Number(w.heartbeat_age_seconds)).toBeGreaterThanOrEqual(0);
  });

  it("pg_monitor cannot read job payloads", async () => {
    await expect(asMonitor((tx) => tx`SELECT payload FROM jobs LIMIT 1`)).rejects.toThrow(/permission denied/);
  });
});
