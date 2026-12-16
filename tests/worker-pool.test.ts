import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeSql, sql } from "@/server/db";
import { enqueue, type Job } from "@/server/queue";
import { createJobPool } from "@/worker/pool";
import { runJob } from "@/worker/run";
import { resetDb } from "./helpers";

afterAll(closeSql);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Enqueue one slow job first, then fast ones; return a handler that records when each job finished. */
async function setup(fast: number) {
  await enqueue("notify", { name: "slow", ms: 400 }, { runAt: new Date(Date.now() - 60_000) });
  for (let i = 0; i < fast; i++) await enqueue("notify", { name: `fast${i}`, ms: 20 }, { runAt: new Date(Date.now() - 30_000 + i) });
  const t0 = Date.now();
  const doneAt: Record<string, number> = {};
  const run = (job: Job) =>
    runJob(job, async (j) => {
      await sleep(Number(j.payload.ms));
      doneAt[String(j.payload.name)] = Date.now() - t0;
    });
  return { doneAt, run };
}

describe("worker job pool (#42)", () => {
  beforeEach(resetDb);

  it("keeps fast jobs moving while a slow one runs", async () => {
    const { doneAt, run } = await setup(6);
    const pool = createJobPool(2, run);
    while (Object.keys(doneAt).length < 7) {
      if ((await pool.fill()) === 0) await pool.next(50);
    }
    await pool.idle();
    const fast = Object.entries(doneAt).filter(([k]) => k.startsWith("fast")).map(([, v]) => v);
    // All six fast jobs went through the second slot before the slow job finished.
    expect(Math.max(...fast)).toBeLessThan(doneAt.slow);
    const [{ done }] = await sql`SELECT count(*)::int AS done FROM jobs WHERE status = 'done'`;
    expect(done).toBe(7);
  });

  it("never runs more jobs than its concurrency", async () => {
    for (let i = 0; i < 10; i++) await enqueue("notify", { name: `j${i}` }, { runAt: new Date(Date.now() - 1000) });
    let now = 0;
    let peak = 0;
    const pool = createJobPool(3, (job) =>
      runJob(job, async () => {
        peak = Math.max(peak, ++now);
        await sleep(30);
        now--;
      }),
    );
    let started = 0;
    while (started < 10) {
      const n = await pool.fill();
      started += n;
      expect(pool.running).toBeLessThanOrEqual(3);
      if (n === 0) await pool.next(50);
    }
    await pool.idle();
    expect(peak).toBe(3);
    expect(pool.running).toBe(0);
  });

  it("records a failing job and keeps the pool going", async () => {
    await enqueue("notify", { name: "bad" }, { runAt: new Date(Date.now() - 1000), maxAttempts: 1 });
    await enqueue("notify", { name: "good" }, { runAt: new Date(Date.now() - 500) });
    const pool = createJobPool(2, (job) =>
      runJob(job, async (j) => {
        if (j.payload.name === "bad") throw new Error("boom");
      }),
    );
    expect(await pool.fill()).toBe(2);
    await pool.idle();
    const rows = await sql`SELECT payload->>'name' AS name, status FROM jobs ORDER BY run_at`;
    expect(rows.map((r) => [r.name, r.status])).toEqual([["bad", "failed"], ["good", "done"]]);
  });
});
