# ADR 0016: Idempotency for owner message sends

**Status:** Accepted

## Context

The dashboard owner-send endpoint calls a messaging provider before storing the outbound message. If the provider accepts a message but the HTTP response is lost, a client retry can otherwise send the same customer-facing text again.

## Decision

- The endpoint accepts an optional `Idempotency-Key` header (1–128 ASCII letters, digits, dot, underscore, colon or hyphen).
- The key is scoped to both the authenticated project and conversation. The normalized request payload is fingerprinted with SHA-256.
- A durable `pending` row is inserted before the provider call. A concurrent request with the same key and payload receives HTTP 409 `idempotency_in_progress`; the same key with a different payload receives HTTP 409 `idempotency_key_reused`.
- After provider acceptance, the outbound message row and the completed replay response are committed in one database transaction. A matching retry then receives the original response without another provider call.
- Completed records are retained for seven days and expired completed records are opportunistically deleted on subsequent keyed sends. Pending records are retained until an operator resolves the delivery uncertainty; they are not automatically deleted or retried.
- Requests without the header retain the previous behaviour for backward compatibility.

## Delivery guarantee and uncertainty window

This is durable request deduplication, not exactly-once delivery. A provider may accept a send while the application loses the response or fails before committing the message and replay result. In that case the key remains pending and retries fail closed with HTTP 409 rather than risk a duplicate. An operator must verify delivery with the provider before resolving or removing the pending record and allowing a new send.

## Consequences

- Duplicate browser/client retries cannot trigger concurrent sends for the same scoped key.
- A transient failure may require operator review rather than an automatic retry with the same key.
- Different projects and conversations cannot collide on the same key.
- The application never claims exactly-once delivery where the provider cannot guarantee it.
