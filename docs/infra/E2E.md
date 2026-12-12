# Browser end-to-end tests

Issue #29. Playwright drives a real Chromium against a **production build** of the web app plus the **real worker process**, with a dedicated database (`slotflow_e2e`) and the offline mock model, so nothing leaves the machine and nothing costs money.

| Test | What it proves |
|---|---|
| Landing page in en / ru / kk | Status 200, an `h1`, the title, and **no console errors** |
| `/api/health`, unknown page | Health answers; a missing page is a 404, not a crash |
| Widget chat | A visitor types a price question and the reply with the real price (25 000 ₸) appears: web -> queue -> worker -> web |
| Unknown widget key | 404 |
| Owner dashboard by secret link | The business name is shown; a malformed token is a 404; a well-formed wrong token reveals nothing |

## Run it

```bash
createdb slotflow_e2e                      # once; any Postgres with pgvector
DATABASE_URL=postgres://postgres:postgres@localhost:5432/slotflow_e2e npm run db:migrate
npx next build
npm run e2e
```

`npm run e2e:gate` does all three steps in one command (migrate the e2e database, build, run the suite) and exits non-zero on the first failure; it is the last step of the orchestrator's QA gate (`docs/agents/ORCHESTRATOR.md`, #163).

Set `E2E_DATABASE_URL` to use another database. Where the Playwright browser is not downloaded, point `PW_CHROMIUM_PATH` at a Chromium binary. CI runs this as its own job (`e2e` in `.github/workflows/ci.yml`).

## Scope

This is a smoke-level suite of the main user journeys. Dashboard editing flows, the WhatsApp QR flow and the integrations are covered by the Vitest suites against fakes, not here.
