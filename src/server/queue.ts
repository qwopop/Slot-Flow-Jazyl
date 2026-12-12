import { sql } from "./db";
import { currentTraceparent } from "./telemetry";

export type JobType =
  | "reply"
  | "followup.scan"
  | "index_document"
  | "notify"
  | "webhook.deliver"
  | "maintenance.inactive"
  | "wa_qr.send"
  | "sheets.sync"
  | "amo.sync"
  | "bitrix.sync"
  | "airtable.sync";

export interface EnqueueOptions {
  runAt?: Date;
  idempotencyKey?: string;
  maxAttempts?: number;
}

/** Enqueue a job. With an idempotency key, a pending duplicate is not created (returns null). */
export async function enqueue(type: JobType, payload: Record<string, unknown>, opts: EnqueueOptions = {}) {
  const rows = await sql`
    INSERT INTO jobs (type, payload, run_at, idempotency_key, max_attempts, traceparent)
    VALUES (${type}, ${sql.json(payload)}::jsonb, ${opts.runAt ?? new Date()}, ${opts.idempotencyKey ?? null}, ${opts.maxAttempts ?? 5}, ${currentTraceparent()})
    ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL AND status = 'pending' DO NOTHING
    RETURNING id`;
  return rows[0]?.id ?? null;
}

/**
 * Debounced enqueue: if a pending job with this key exists, push its run_at forward;
 * otherwise create it. Used so several customer messages in a row get one answer.
 */
export async function enqueueDebounced(type: JobType, payload: Record<string, unknown>, key: string, runAt: Date) {
  const updated = await sql`
    UPDATE jobs SET run_at = GREATEST(run_at, ${runAt}) WHERE idempotency_key = ${key} AND status = 'pending' RETURNING id`;
  if (updated.length) return updated[0].id;
  return enqueue(type, payload, { runAt, idempotencyKey: key });
}

export interface Job {
  id: string;
  type: JobType;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
  /** W3C trace context of the request that enqueued the job (null when it was not traced). */
  traceparent?: string | null;
}

/** Claim up to `limit` due jobs atomically. */
export async function claimJobs(limit = 10): Promise<Job[]> {
  const rows = await sql`
    UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM jobs WHERE status = 'pending' AND run_at <= now()
      ORDER BY run_at LIMIT ${limit} FOR UPDATE SKIP LOCKED
    )
    RETURNING id, type, payload, attempts, max_attempts, traceparent`;
  return rows as unknown as Job[];
}

export async function completeJob(id: string) {
  await sql`UPDATE jobs SET status = 'done', locked_at = NULL WHERE id = ${id}`;
}

/** Retry with exponential backoff, or mark failed after max attempts. */
export async function failJob(job: Job, err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  if (job.attempts >= job.max_attempts) {
    await sql`UPDATE jobs SET status = 'failed', last_error = ${msg.slice(0, 2000)}, locked_at = NULL WHERE id = ${job.id}`;
  } else {
    const delaySec = Math.min(600, 5 * 2 ** (job.attempts - 1));
    await sql`UPDATE jobs SET status = 'pending', last_error = ${msg.slice(0, 2000)}, locked_at = NULL,
      run_at = now() + make_interval(secs => ${delaySec}) WHERE id = ${job.id}`;
  }
}

/** Jobs stuck in 'running' (worker crashed) go back to pending. */
export async function recoverStuckJobs() {
  await sql`UPDATE jobs SET status = 'pending', locked_at = NULL WHERE status = 'running' AND locked_at < now() - interval '5 minutes'`;
}
