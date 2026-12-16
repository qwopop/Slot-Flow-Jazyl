import { claimJobs, type Job } from "@/server/queue";
import { runJob } from "./run";

/**
 * Keeps up to `concurrency` jobs running at all times (#42). The old loop claimed a batch and waited for all of it,
 * so one slow reply (an LLM call, or up to 40 s of human-like pacing on messenger channels) held back every job
 * behind it and the loop's heartbeat and polling with them. Here a finished job frees its slot at once, and the
 * worker loop keeps turning while jobs run.
 */
export function createJobPool(concurrency: number, run: (job: Job) => Promise<void> = (job) => runJob(job)) {
  const inFlight = new Set<Promise<void>>();
  return {
    get running() {
      return inFlight.size;
    },
    /** Claim as many due jobs as there are free slots and start them without waiting. Returns how many started. */
    async fill(): Promise<number> {
      const free = concurrency - inFlight.size;
      if (free <= 0) return 0;
      const jobs = await claimJobs(free);
      for (const job of jobs) {
        const p: Promise<void> = run(job)
          .catch(() => undefined) // runJob already records failures; never let one job reject the pool
          .finally(() => inFlight.delete(p));
        inFlight.add(p);
      }
      return jobs.length;
    },
    /** Resolve when any running job finishes or after `ms`, whichever is first. */
    async next(ms: number): Promise<void> {
      let timer: NodeJS.Timeout | undefined;
      const wait = new Promise<void>((r) => (timer = setTimeout(r, ms)));
      await Promise.race([wait, ...inFlight]);
      clearTimeout(timer);
    },
    /** Wait for every running job (graceful shutdown). */
    async idle(): Promise<void> {
      await Promise.all([...inFlight]);
    },
  };
}
