/**
 * Measures the Postgres paths an ADR-0009 decision rests on (#41): the job queue (enqueue, claim, complete) and the
 * rate limiter, using the real code in src/server. Run it against a scratch database:
 *   DATABASE_URL=postgres://.../slotflow_test npm run bench:queue -- --jobs 5000 --concurrency 16
 * It deletes every row in `jobs` and `rate_limits` first, so never point it at real data.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
import { parseArgs } from "node:util";
import { closeSql, sql } from "@/server/db";
import { claimJobs, completeJob, enqueue } from "@/server/queue";
import { rateLimit } from "@/server/ratelimit";

const { values } = parseArgs({
  options: { jobs: { type: "string", default: "5000" }, concurrency: { type: "string", default: "16" }, batch: { type: "string", default: "10" } },
});
const jobs = Number(values.jobs);
const concurrency = Number(values.concurrency);
const batch = Number(values.batch);

/** Run `total` calls of `fn` with `concurrency` in flight; returns calls per second and the p95 latency in ms. */
async function measure(total: number, fn: (i: number) => Promise<void>) {
  const latencies: number[] = [];
  let next = 0;
  const started = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let i = next++; i < total; i = next++) {
        const t = performance.now();
        await fn(i);
        latencies.push(performance.now() - t);
      }
    }),
  );
  const seconds = (performance.now() - started) / 1000;
  latencies.sort((a, b) => a - b);
  return { seconds, perSecond: Math.round(total / seconds), p95ms: Number(latencies[Math.floor(latencies.length * 0.95)].toFixed(2)) };
}

await sql`DELETE FROM jobs`;
await sql`DELETE FROM rate_limits`;

const enq = await measure(jobs, (i) => enqueue("notify", { n: i }).then(() => undefined));

let drained = 0;
const drain = await measure(Math.ceil(jobs / batch), async () => {
  const claimed = await claimJobs(batch);
  for (const j of claimed) await completeJob(j.id);
  drained += claimed.length;
});

const limit = await measure(jobs, (i) => rateLimit(`bench:${i % 200}`, 1_000_000, 60).then(() => undefined));

console.log(JSON.stringify({ jobs, concurrency, batch, drained, enqueue: { perSecond: enq.perSecond, p95ms: enq.p95ms }, claimAndComplete: { jobsPerSecond: Math.round(drained / drain.seconds), p95msPerBatch: drain.p95ms }, rateLimit: { perSecond: limit.perSecond, p95ms: limit.p95ms } }, null, 2));
await sql`DELETE FROM jobs`;
await sql`DELETE FROM rate_limits`;
await closeSql();
