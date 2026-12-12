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
   - an injectable fetch (`setXFetch`) so tests never touch the network; every call goes through `resilientFetch` (timeout, retry, circuit breaker) and says whether it is `idempotent`: a create (`POST`) must not be repeated after a timeout, an update by id may be. Use `safe-fetch.ts` instead when the address is owner-supplied (SSRF); a fixed vendor host needs neither;
   - map the vendor's HTTP errors to a small set of codes (bad token, forbidden, not found, rate limited, unreachable) so the dashboard can explain each one;
   - `info(projectId)` returning `{ enabled: false }` or the connected state (no secrets);
   - `connect` proves the credentials with a cheap read **before** saving anything (for example one record of the table), `check`, `disconnect`, `resync`;
   - `queueXSync(projectId, leadId)` (cheap when not connected, idempotency key per lead) and `syncLeadToX(payload)` (throws on failure so the queue retries).
3. **Job type**: add `"x.sync"` to `JobType` in `src/server/queue.ts` and a `case` (plus its import) in `src/worker/run.ts`.
4. **Hook**: call the new `queueXSync` from `leadChanged` in `src/server/integrations/index.ts`.
5. **Admin routes** in `src/server/admin-api.ts` (`GET/POST/DELETE integrations/<name>` plus `check`, `resync`).
6. **Dashboard panel** in `src/components/dashboard/IntegrationsTab.tsx`, rendered in the tab's list at the bottom of the file; **every string in en, kk and ru** (`src/i18n/dictionaries/`), including the `errors` codes the module throws (the `errors` block is separate from the panel's own block).
7. **Contract and docs**: add the routes and a typed info schema to `docs/specs/openapi.yaml`, run `npm run api:types`. Add one line per new table to `PURPOSES` in `scripts/lib/data-model.ts` **before** `npm run docs:data-model`, which fails for a table without one. Add a line to `CHANGELOG.md`.

## Wiring check (helper script)

After step 7, and again before the PR:

```bash
node .agents/skills/add-integration/scripts/check-integration.mjs <name>   # the module file name, e.g. airtable
```

It prints `ok` or `MISSING -> what to add` for the migration, a `PURPOSES` line per new table, the module, job type, worker case, `leadChanged` hook, admin routes, panel, en/kk/ru strings, OpenAPI paths, test file and changelog line, and exits 1 until nothing is missing. When the job type, panel, queue function, dictionary key or error-code prefix differ from the module name, pass `--job`, `--panel`, `--queue`, `--dict`, `--errors` (google-sheets: `--job sheets.sync --panel SheetsPanel --queue queueSheetSync --dict sheets`). It reads files only. It cannot tell whether secrets are encrypted or whether tests use fakes; review those by hand.

## Tests (required, written first for bugs)

- connect with a bad address/token, connect OK, sync on lead create and on lead edit, no duplicate rows, test-chat leads are not sent, failure keeps `last_error` visible and the job retries.
- raw columns hold no clear-text secret (see `tests/google-sheets.test.ts`);
- a record deleted on the vendor's side is created again on the next sync;
- build token-shaped fixtures at runtime (`"x".repeat(14)`), not as literals: gitleaks scans the whole history;
- a real customer chat (Telegram test helpers `captureTelegram`, `tgUpdate`, then `drain()`) ends up in the fake, which proves the `leadChanged` hook and the worker case, not only the module.
- the real-response check in `tests/openapi.test.ts` covers the new info route.

Then run the wiring check above and the **ship-check** skill. Say plainly in the PR that the integration was tested against fakes, not the live service.
