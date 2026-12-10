---
name: add-integration
description: Add a new external integration (like Google Sheets, amoCRM, Bitrix24) to SlotFlow following the repo's one pattern. Use when asked to connect a CRM, spreadsheet, calendar or any third-party API that should receive leads or bookings.
---

# add-integration

Every integration has the same seven parts. Copy the closest existing one (`src/server/integrations/google-sheets.ts` is the smallest, `amocrm.ts` the fullest) instead of inventing a shape.

## Before you start

- A labeled GitHub Issue exists (label `feature`) and you are on a branch, not `main`.
- You know what the owner must provide (token, webhook, address). Anything secret is **encrypted** with `encrypt`/`decrypt` from `src/server/crypto.ts`; never store it in clear text.

## Workflow

1. **Migration**: new forward-only file in `db/migrations/` (next number). One row per project, `project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE`, encrypted credential column(s), `last_error`, `last_sync_at`, `synced_count`. Add a mapping table if leads must update instead of duplicate (see `amocrm_links`).
2. **Module** `src/server/integrations/<name>.ts`:
   - an injectable fetch (`setXFetch`) so tests never touch the network, and external calls go through `safe-fetch.ts` when the address is owner-supplied;
   - `info(projectId)` returning `{ enabled: false }` or the connected state (no secrets);
   - `connect`, `check`, `disconnect`, `resync`;
   - `queueXSync(projectId, leadId)` (cheap when not connected, idempotency key per lead) and `syncLeadToX(payload)` (throws on failure so the queue retries).
3. **Job type**: add `"x.sync"` to `JobType` in `src/server/queue.ts` and a `case` in `src/worker/run.ts`.
4. **Hook**: call the new `queueXSync` from `leadChanged` in `src/server/integrations/index.ts`.
5. **Admin routes** in `src/server/admin-api.ts` (`GET/POST/DELETE integrations/<name>` plus `check`, `resync`).
6. **Dashboard panel** in `src/components/dashboard/IntegrationsTab.tsx`; **every string in en, kk and ru** (`src/i18n/dictionaries/`).
7. **Contract and docs**: add the routes and a typed info schema to `docs/specs/openapi.yaml`, run `npm run api:types` and `npm run docs:data-model`.

## Tests (required, written first for bugs)

- connect with a bad address/token, connect OK, sync on lead create and on lead edit, no duplicate rows, test-chat leads are not sent, failure keeps `last_error` visible and the job retries.
- raw columns hold no clear-text secret (see `tests/google-sheets.test.ts`).
- the real-response check in `tests/openapi.test.ts` covers the new info route.

Then run the **ship-check** skill. Say plainly in the PR that the integration was tested against fakes, not the live service.
