# Specifications

Single source of truth for what the system does. Change the spec in the same PR as the code (`spec` label).

| File | Purpose | Status |
|---|---|---|
| `PRD.md` | product requirements; every acceptance criterion names the test that proves it | done (#22) |
| `ARCHITECTURE.md` | components, message flow, job queue, security model, failure modes, limits | done (#4) |
| `DATA_MODEL.md` | tables, ER diagram and invariants, generated from the live schema (`npm run docs:data-model`; `tests/data-model.test.ts` fails if it drifts) | done (#4) |
| `openapi.yaml` | OpenAPI 3.1 contract: every route; typed responses for the public, owner REST, widget, health and dashboard read endpoints | done (#1, #9); dashboard writes still loose |
| `../adr/` | architecture decision records (copy `0000-template.md`): 0001 queue, 0002 admin link, 0003 LLM fallback, 0004 pgvector, 0005 OpenAPI gate, 0006 booking lock | done (#22); add one per new decision |

## Contract gates (zero drift)

`tests/openapi.test.ts` and CI fail when:
- the spec is not valid OpenAPI 3.1, or an `operationId` is missing or duplicated;
- a route exists in code but not in the spec, or the other way round (Next.js route files, the `/api/v1` route list in `src/server/v1-routes.ts`, and the dashboard route table in `src/server/admin-api.ts`);
- a real response (run against the test database after a real customer flow) no longer matches its schema;
- `src/lib/api-types.ts` (generated with `npm run api:types`) is stale (`npm run api:check`).

Workflow for an API change: edit `openapi.yaml` in the same PR, run `npm run api:types`, run `npm test`. Dashboard (`/api/admin/*`) read endpoints are typed and checked against real responses; the write endpoints' request and response bodies are still permissive objects, tighten them endpoint by endpoint.
