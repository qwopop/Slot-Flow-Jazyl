# Testing guidelines

Read before writing tests. Stack: vitest, a real PostgreSQL database.

- Run: `npm test` (all) or `npx vitest run tests/amocrm.test.ts` (one file)
- Database: `slotflow_test` (`TEST_DATABASE_URL` overrides the default in `tests/setup.ts`). Run `npm run db:migrate` against it first
- `tests/setup.ts` forces `LLM_PROVIDER=mock`, no reply pacing, zero debounce, a fixed `ENCRYPTION_KEY`. Do not call real LLMs
- Each file: `afterAll(closeSql)` and `beforeEach(resetDb)`; build fixtures with `makeProject` and friends from `tests/helpers.ts`
- External services are never reached: inject fakes (`setSheetsFetch`, `setAmoFetch`, `captureTelegram()`, `setAdapterOverride`) and reset them in `afterEach`
- Drive the worker with `tick()` / `drain()` rather than sleeping
- New behaviour needs a test. A bug gets a failing reproducing test first, then the fix
- Contract and schema have gates: `tests/openapi.test.ts` (route/spec drift) and `tests/data-model.test.ts` (run `npm run docs:data-model` after a migration)
- Keep tests per feature in `tests/<feature>.test.ts`; no `any` except with an explanatory eslint-disable like the existing fakes
