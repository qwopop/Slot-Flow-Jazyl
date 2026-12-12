# ADR 0009: Queue, rate limits and hot reads stay in PostgreSQL at 100K users

- Status: accepted on 2026-12-12, to be re-checked against the real 100K-tier run (#55)
- Issue: #41
- Extends: [ADR 0001](0001-postgres-job-queue.md), [ADR 0007](0007-pgbouncer-transaction-pooling.md)

## Context
ADR 0001 chose a Postgres job queue. The brief names Redis or a queue for decoupling heavy work, and asks that the
choice at 100K users rest on load-test data. Three things could move to Redis: the job queue (`src/server/queue.ts`),
the rate limiter (`src/server/ratelimit.ts`) and hot-read caching.

## What was measured
`npm run bench:queue` runs the real application code against a scratch database: enqueue, claim a batch of 10 with
`FOR UPDATE SKIP LOCKED`, complete each job, and the fixed-window rate limiter over 200 keys. 5,000 operations,
16 concurrent clients, three runs, PostgreSQL 16 and the benchmark on the same 4-core container, default settings,
no PgBouncer. Redis 7.0.15 was measured on the same machine with `redis-benchmark -t lpush,rpop,incr -c 16 -n 100000`
(no persistence).

| Operation | PostgreSQL (3 runs) | Redis, same machine |
|---|---|---|
| Enqueue a job | 14,200 - 15,000 / s, p95 2.6 - 2.9 ms | LPUSH 92,500 / s |
| Claim and complete a job (batches of 10) | 13,700 - 16,400 jobs / s, p95 16 - 22 ms per batch | RPOP 99,000 / s |
| Rate-limit check | 22,200 - 26,700 / s, p95 1.2 - 1.6 ms | INCR 93,200 / s |

Redis is about 3.5 to 6.5 times faster per operation. The Redis column is a raw command with no persistence and no
at-least-once semantics, so it is a ceiling, not a comparable queue.

## Demand to compare with
The 100K tier plans 5,000 concurrent users and about 340 requests per second at the edge (`npm run loadtest --
--tier 100K --dry-run`). Only a minority of requests create a job (a customer message creates one reply job, plus
follow-ups). Even if every request created one job and one rate-limit check, demand is below 700 operations per
second, about 3 to 5 % of what Postgres handled here. The model call, not the queue, takes seconds.

## Decision
Keep the queue, the rate limiter and the caching in PostgreSQL. No Redis service is added, so there is no follow-up
issue for a migration.

## Why
- Headroom is large (20 to 40 times the planned peak) on a small machine, and the planned database is the same size
  or larger.
- A job is enqueued in the same transaction as the data change that caused it, and the idempotency key keeps one reply
  per customer message. A second store would break that guarantee or need an outbox.
- One stateful system to back up, secure and restore (the restore drill already covers it).
- Caching: hot reads (project config, knowledge search) are served by indexed Postgres queries and a pooled
  connection; no measurement shows them as the bottleneck.

## Alternatives considered
- **Redis for rate limits only:** the fastest win per operation (3.5x), but the limiter is not the bottleneck at 700
  operations per second and a second store would have to be operated for it.
- **Redis or SQS for the queue:** see ADR 0001; same objections plus the loss of transactional enqueue.

## Consequences and when to revisit
- The queue shares database capacity. This benchmark is an isolated best case: it does not run beside the web
  traffic, the vector search or the database under replication. The 100K-tier run (#55) must record database CPU and
  `cnpg_slotflow_queue_oldest_due_seconds`.
- Reopen this decision if, in that run, the oldest due job exceeds 120 s (the SLO) with the worker not CPU bound, or
  the database CPU stays above 60 % with queue statements at the top of `pg_stat_statements`. First steps before
  Redis: raise worker replicas (jobs are claimed with `SKIP LOCKED`), cut the polling interval cost, partition or
  vacuum the `jobs` table more often.
