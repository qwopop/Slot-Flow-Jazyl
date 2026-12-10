# ADR 0005: OpenAPI 3.1 as the contract, enforced by tests, with generated types

- Status: accepted
- Date: 2026-12-10
- Issue: #1 (extended by #9)

## Context
The dashboard, the public REST API, the widget and the integrations all depend on response shapes. Without a gate, a renamed field breaks a screen silently.

## Decision
`docs/specs/openapi.yaml` lists every route and types every read response. `tests/openapi.test.ts` fails when a route exists in code but not in the spec (or the reverse), when a real response (after a real customer flow) does not match its schema, or when an operation is left untyped. `src/lib/api-types.ts` is generated from the spec and CI fails if it is stale. `DATA_MODEL.md` is generated from the live schema with the same kind of gate.

## Alternatives considered
- **Spec generated from code:** the spec would then confirm whatever the code does instead of constraining it.
- **No spec, TypeScript types only:** does not cover the public API, webhooks or external consumers.

## Consequences
- Contract drift is caught in CI; documentation cannot rot.
- Writing an endpoint costs more: the spec, the types and a test change with it. Dashboard write endpoints are still loosely typed (tracked in `docs/specs/README.md`).
