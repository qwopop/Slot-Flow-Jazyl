# Specifications

Single source of truth for what the system does. Change the spec in the same PR as the code (`spec` label).

| File | Purpose | Status |
|---|---|---|
| `PRD.md` | product requirements; every acceptance criterion names the test that proves it | done (#22) |
| `ARCHITECTURE.md` | components, message flow, job queue, security model, failure modes, limits | done (#4) |
| `DATA_MODEL.md` | tables, ER diagram and invariants, generated from the live schema (`npm run docs:data-model`; `tests/data-model.test.ts` fails if it drifts) | done (#4) |
| `openapi.yaml` | OpenAPI 3.1 contract: every route; typed responses for the public, owner REST, widget, health and dashboard read endpoints | done (#1, #9); dashboard writes still loose |
| `CHANGELOG.md` | version history of the specs; a spec changed without a new version and a row here fails `npm test` (#165) | done (#165) |
| `../adr/` | architecture decision records (copy `0000-template.md`): 0001 queue, 0002 admin link, 0003 LLM fallback, 0004 pgvector, 0005 OpenAPI gate, 0006 booking lock, 0007 PgBouncer, 0008 platform (AKS, superseded), 0009 queue, cache and rate limits stay in Postgres, 0010 platform (AWS EKS) | done (#22); add one per new decision |

## Versions

`PRD.md`, `ARCHITECTURE.md` and `openapi.yaml` declare a version; `DATA_MODEL.md` declares the latest migration as its schema version. `npm run specs:version` prints the current versions and hashes; `CHANGELOG.md` has the rules and the history. An API change therefore needs three things in the same PR: the new `openapi.yaml` (with a bumped `info.version`), a changelog row, and `npm run api:types`.

## Contract gates (zero drift)

`tests/openapi.test.ts` and CI fail when:
- the spec is not valid OpenAPI 3.1, or an `operationId` is missing or duplicated;
- a route exists in code but not in the spec, or the other way round (Next.js route files, the `/api/v1` route list in `src/server/v1-routes.ts`, and the dashboard route table in `src/server/admin-api.ts`);
- a real response (run against the test database after a real customer flow) no longer matches its schema;
- `src/lib/api-types.ts` (generated with `npm run api:types`) is stale (`npm run api:check`).

Workflow for an API change: edit `openapi.yaml` in the same PR, run `npm run api:types`, run `npm test`. Dashboard (`/api/admin/*`) read endpoints are typed and checked against real responses; the write endpoints' request and response bodies are still permissive objects, tighten them endpoint by endpoint.
