# ADR 0001: Use PostgreSQL as the job queue (no Redis or message broker)

- Status: accepted (recorded retroactively on 2026-12-10; the decision was made when the worker was written)
- Issue: #22

## Context
Replies, follow-ups, document indexing, CRM syncs and webhooks must run outside the HTTP request, survive a crash, and never answer the same customer message twice. The product already needs PostgreSQL for all its state and for vector search.

## Decision
The queue is a table in the same database (`jobs`, `src/server/queue.ts`). Workers claim rows with `FOR UPDATE SKIP LOCKED`, deduplicate with an `idempotency_key`, retry with exponential backoff (`min(600, 5 * 2^(attempts-1))` seconds, default 5 attempts) and recover jobs stuck in `running` for more than 5 minutes.

## Alternatives considered
- **Redis + BullMQ or SQS:** a second stateful service to run, secure and back up, and enqueueing could no longer share a transaction with the data change that caused it. Not needed at the current scale.
- **Run work inside the web request:** a model call or a CRM call can take many seconds; a crash would lose the reply.

## Consequences
- One system to operate; a job can be enqueued in the same transaction as its data.
- The queue shares the database's capacity. Queue polling and job rows are expected to be the first load on Postgres; the load tests (`docs/load-testing/`) must measure this, and moving to a broker stays possible behind `enqueue()` and `tick()`.
