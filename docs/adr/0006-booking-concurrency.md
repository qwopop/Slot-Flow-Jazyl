# ADR 0006: Serialize bookings per business with an advisory lock

- Status: accepted
- Date: 2026-12-10
- Issue: #5

## Context
A reproducing test showed six simultaneous requests for the same slot all succeeding: the free-slot check and the insert were separate steps. Free slots are computed from working hours minus existing bookings, which a simple unique constraint cannot express.

## Decision
`createBooking` runs the check and the insert in one transaction under `pg_advisory_xact_lock(hashtext('booking:' || project_id))`. The check reads through the same connection so the pool is never asked for a second connection while the lock is held.

## Alternatives considered
- **An exclusion constraint** (`EXCLUDE USING gist` on a time range per project): the strongest guarantee, but needs the `btree_gist` extension, which not every Postgres install (including the owner's Windows setup) provides, and a migration that fails if old data already overlaps.
- **Retry on conflict without a lock:** still allows the race without a constraint.

## Consequences
- One booking at a time per business; contention is negligible because a business books a handful of slots per day.
- The guarantee lives in code, not in the schema: any new code that inserts into `bookings` must go through `createBooking` (stated in `DATA_MODEL.md`). Revisit with the exclusion constraint if `btree_gist` becomes a safe assumption.
