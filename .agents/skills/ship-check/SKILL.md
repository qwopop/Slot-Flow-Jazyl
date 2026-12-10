---
name: ship-check
description: Run the full SlotFlow pre-PR gate (typecheck, lint, contract and doc drift, i18n, tests, build, secrets) and report each step honestly. Use before opening or updating a PR, after changing a migration, openapi.yaml, an admin route or a dictionary, or when CI failed and you want to reproduce it locally.
---

# ship-check

CI runs these exact steps. Passing here is the cheapest way to avoid a red PR.

## Workflow

1. Make sure Postgres is up and migrated: `slotflow_test` is used by `npm test` (see `tests/setup.ts`).
   - Linux container: `service postgresql start`, wait ~4 s, then `npx tsx scripts/migrate.ts --url postgres://postgres:postgres@localhost:5432/slotflow_test`.
2. Run `bash .agents/skills/ship-check/check.sh`. It stops at the first failing step and prints which one.
3. If a **generated file** is stale, regenerate it, read the diff, and commit it with the change that caused it:
   - `npm run api:types` (after editing `docs/specs/openapi.yaml`)
   - `npm run docs:data-model` (after a migration)
4. Fix the cause, never the check. Do not skip, quarantine or loosen a test to get green; a flaky test gets a reproducing test and a root-cause fix.
5. Report to the user step by step: passed, failed (with the output), or not run (with the reason). If the build or a test was not run, say so.

## Checklist

- [ ] typecheck, lint
- [ ] `api:check` (spec and generated types agree), `i18n:check` (en, kk, ru have identical keys)
- [ ] DATA_MODEL.md matches the schema (covered by `tests/data-model.test.ts`)
- [ ] all tests pass
- [ ] `npx next build` compiles
- [ ] no secrets staged (`git status`, never `git add` an `.env*` file)
- [ ] the commit references its issue (`Closes #N` / `Refs #N`)

## Gotchas

- A fresh checkout has no Next-generated `PageProps` types: `npm run typecheck` runs `next typegen` first, plain `tsc` will fail.
- Postgres sorting depends on the machine's collation; never rely on SQL `ORDER BY` of names in generated docs.
- `.env.local` overrides `.env`.
