# Spec changelog

Every spec in this folder has a version, and every version has a row here. A spec edited without a new version and a new row fails `npm test` (`tests/spec-versions.test.ts`), so the history of what the product promised cannot be skipped.

Versioning started on 2026-12-12 at **1.0.0** as a baseline. Nothing before that was versioned; the earlier history is in git (`git log -- docs/specs/<file>`: PRD 1 commit, ARCHITECTURE 4, DATA_MODEL 6, openapi 7 at the time of the baseline). No past versions have been made up.

## How to change a spec

1. Edit the spec and bump its version (`Version:` under the title, or `info.version` in `openapi.yaml`).
2. Run `npm run specs:version` to print each spec's version and content hash.
3. Add a row below with the new version, the date, the issue or PR, a one-line change and the hash.
4. Run `npm test`. For the contract, also run `npm run api:types`.

Rules: **patch** for a clarification that changes no promise, **minor** for a new requirement, endpoint or behaviour, **major** for a breaking change (a requirement dropped, or an API path, field or meaning that existing clients rely on). The hash covers the file without its version line, so the version bump alone never changes it.

`DATA_MODEL.md` is generated from the database and carries its own version: the latest migration (`Schema version:` near the top). It cannot be edited by hand, so it needs no row here; `tests/data-model.test.ts` fails when it is stale.

| Spec | Version | Date | Ref | Change | Hash |
|---|---|---|---|---|---|
| PRD | 1.0.0 | 2026-12-12 | #165 | Baseline when versioning started | `c2bf1dfabfe1de63` |
| PRD | 1.1.0 | 2026-12-15 | #68 | Agency is the buyer; agency mode lite planned; what the gstack reviews cut | `c94b573b3fe9cc99` |
| PRD | 1.1.1 | 2026-12-15 | #70 | Correction: no client has paid for a pilot; evidence is 4 signed LOIs | `4c186f34b4fde417` |
| PRD | 1.2.0 | 2026-12-15 | #68 | Agency white-label widened to the creation page and dashboard (agencies' answer) | `4861471e841eb19d` |
| PRD | 1.3.0 | 2026-12-15 | #69 | Track A with ConvertLabs (TrustMRR) as the reference; starting niche named | `499bbf3dcee9831e` |
| PRD | 1.4.0 | 2026-12-16 | #247 | White-label (#216) and agency plan (#237) moved from planned to built; sign-off link still planned | `a174a933ced025ec` |
| ARCHITECTURE | 1.0.0 | 2026-12-12 | #165 | Baseline when versioning started | `51f9d1d16861cf07` |
| OpenAPI | 1.0.0 | 2026-12-12 | #165 | Baseline when versioning started (the file said 0.1.0 before) | `d9d6a6e13d2ecc0b` |
| OpenAPI | 1.1.0 | 2026-12-15 | #199 | New GET /api/serving: Service readiness that ignores the database, so a failover keeps replicas in rotation | `047b50aeff87222f` |
| OpenAPI | 1.2.0 | 2026-12-15 | #216 | Agency white-label: optional `agencyCode` on POST /api/projects, `branding` on the widget config | `5204672f3a8237d4` |
| OpenAPI | 1.3.0 | 2026-12-16 | #237 | `agency` plan accepted by `POST /api/events` (pricing click) and `POST /api/pilot` | `30fb092d762d9a41` |
| OpenAPI | 1.4.0 | 2026-12-16 | #232 | New `GET /api/admin/leads/export.csv` and `GET /api/v1/leads/export.csv`: all leads of a bot as CSV | `4cc7bad93b6c5fd7` |
| OpenAPI | 1.5.0 | 2026-12-17 | #270 | `nightReplies` (night conversations, bot-answered, share) on the owner `Analytics` response | `e99ac4f4f3b7684e` |
| OpenAPI | 1.6.0 | 2026-12-17 | #280 | `botMedianResponseSeconds` and `botP90ResponseSeconds` (bot-only reply time, within 24 hours) on the owner `Analytics` response | `0c4a9d825b0e2d72` |
| OpenAPI | 1.7.0 | 2026-12-17 | #357 | OAuth 2.1 for the MCP connector: `/api/oauth/{protected-resource,metadata,register,authorize,token}`, `mcpOAuth` security on `POST /api/mcp`, its 401 carries `WWW-Authenticate` | `51506b9cee3a919a` |
