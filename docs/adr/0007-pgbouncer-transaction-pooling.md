# ADR 0007: PgBouncer in transaction mode, bounded pools per process

- Status: accepted
- Date: 2026-12-11
- Issue: #36

## Context
Under load the web Deployment scales out with the HPA and every pod opens its own postgres.js pool. Ten web pods with the old fixed pool of 10 already ask for 100 server connections, the worker adds more, and Postgres degrades well before its `max_connections` (100 by default) is reached. The load-test tiers (10K–100K users, #55) multiply this.

Two places in the code depend on connection semantics:
- `createBooking` takes `pg_advisory_xact_lock` inside a transaction (ADR-0006).
- The queue claims jobs with `FOR UPDATE SKIP LOCKED` in a single statement (ADR-0001).

Neither uses session state that outlives a transaction (no `LISTEN`, no session-level advisory locks, no `SET` outside a transaction), which is what transaction pooling requires.

## Decision
1. **PgBouncer in transaction mode** between all app processes and Postgres. Many client connections share a small set of server connections, and a server connection returns to the pool at the end of each transaction.
2. **Every pool setting comes from the environment** (`poolOptions()` in `src/server/db.ts`): `DB_POOL_MAX`, `DB_CONNECT_TIMEOUT_SECONDS`, `DB_IDLE_TIMEOUT_SECONDS`, `DB_MAX_LIFETIME_SECONDS`, `DB_PREPARE`, `DB_APPLICATION_NAME`.
3. **Prepared statements:** PgBouncer 1.22+ tracks protocol-level prepared statements itself (`max_prepared_statements`, on by default), so `DB_PREPARE` stays `true`. Set `DB_PREPARE=false` only behind an older or managed pooler without that support.
4. **Pool sizes** (client side, per pod):

| Process | `DB_POOL_MAX` | Replicas (HPA) | Client connections |
|---|---|---|---|
| web | 10 | 2–10 | 20–100 |
| worker | 10 (8 concurrent jobs + loop) | 1–3 | 10–30 |
| migration Job | 1 | 1, before deploy | 1 |

PgBouncer: `max_client_conn = 500` (room for HPA bursts), `default_pool_size = 20` server connections per database/user pair, `reserve_pool_size = 5`. Postgres keeps `max_connections = 100`, so the 25 pooled server connections plus admin and replication fit comfortably.

## Verification
Run with the repository's Postgres and a PgBouncer container in transaction mode (PgBouncer 1.25.1, `edoburu/pgbouncer`):

```bash
docker network create slotflow-net
docker run -d --name slotflow-pg --network slotflow-net -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=slotflow_test pgvector/pgvector:pg16
docker run -d --name slotflow-pgb --network slotflow-net -p 6432:5432 \
  -e DATABASE_URL=postgres://postgres:postgres@slotflow-pg:5432/slotflow_test \
  -e POOL_MODE=transaction -e AUTH_TYPE=scram-sha-256 -e MAX_CLIENT_CONN=500 -e DEFAULT_POOL_SIZE=20 edoburu/pgbouncer
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:6432/slotflow_test DB_PREPARE=false \
  npx vitest run tests/quota-rag-booking.test.ts tests/pipeline.test.ts tests/redteam.test.ts tests/db-pool.test.ts
```

Result on 2026-12-11: 32/32 tests pass, including the six-way concurrent booking of one slot (only one wins) and the queue/pipeline tests; PgBouncer logged no errors. The same booking and pipeline tests also pass with `DB_PREPARE=true` (12/12) because PgBouncer 1.25 handles prepared statements.

## Alternatives considered
- **No pooler, bigger `max_connections`:** each Postgres connection is a process with its own memory; it does not survive 100 pods.
- **Session pooling:** safe for everything but gives almost no sharing, since postgres.js keeps connections open.
- **Pooling only inside the app (postgres.js):** already in place, but it cannot share connections across pods.

## Consequences
- New code must not rely on session state across transactions: no `LISTEN/NOTIFY`, no session-level advisory locks, no `SET` outside a transaction. Use `SET LOCAL` or `pg_advisory_xact_lock` inside `sql.begin`.
- Migrations run with a direct connection (`DATABASE_URL` pointing at Postgres, not the pooler), because they may need session-level DDL behaviour.
- Pool sizes are revisited with real numbers in the load-test report (#55) and the bottleneck log (#42).
