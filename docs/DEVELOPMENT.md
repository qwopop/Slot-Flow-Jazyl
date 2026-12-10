# Development workflow

How a feature goes from an idea to a running, tested change. Every stage ends with something you can run and check, and each starts from a fresh agent session so the context stays small. Read [`../CLAUDE.md`](../CLAUDE.md) and [`../AGENTS.md`](../AGENTS.md) first.

```
idea -> spec -> UI with a fake backend -> contract -> real backend -> wire up -> persistence -> ship
```

Commands below are in the [`Makefile`](../Makefile); `make help` lists them.

## 1. Specification

Describe the behaviour precisely before any code: who does what, what the system shows, what it stores. Dictating to an assistant works well; give it as much detail as you can.

- Product level: [`specs/PRD.md`](specs/PRD.md).
- Feature level: a section in the issue, plus the change to `specs/` in the same PR (`spec` label).

## 2. UI first, against a fake backend

For anything with a screen, build the screen before the server work. It is the cheapest way to test whether the spec is right.

- Every backend call from the dashboard goes through one layer: `src/lib/admin-client.ts` (`makeAdminApi`). Components never call `fetch` for `/api/admin/*` themselves.
- To prototype, inject a fake in that layer so the page runs without a server or database, and show it to someone before building the real route.

Prompt for the agent:

```
Build <feature> in src/components/dashboard/. All backend calls go through
src/lib/admin-client.ts. Add the new calls there and a fake implementation used
in tests so the component renders without a server. Add every new string to the
en, kk and ru dictionaries. Add tests.
```

## 3. The contract

Turn what the UI calls into `specs/openapi.yaml`: every path, method, request body, response body, and whether it needs the admin token. The backend gets an exact target instead of a guess from UI code.

```
Read the calls the UI makes in src/lib/admin-client.ts.
Update docs/specs/openapi.yaml: path, method, request and response schemas,
error responses, auth. Then run: make api
```

`tests/openapi.test.ts` and `npm run api:check` (inside `make check`) fail if code and spec disagree.

## 4. Real backend

Implement the routes to match the contract: a route in `src/server/admin-api.ts` (or a Next.js route file), logic in `src/server/`, a job type in `src/server/queue.ts` if it is slow. Integrations follow the pattern in `CLAUDE.md`.

```
Implement the routes added to docs/specs/openapi.yaml, in src/server/admin-api.ts.
Put the logic in its own module under src/server/. Write tests against the real
test database; fake external services with the injected fetch helpers.
```

## 5. Wire up and test by hand

```bash
make migrate
make run
```

Open the dashboard from `make seed`'s admin link, plus a second window as the customer (website widget or Telegram). Change something on one side and confirm it shows up on the other. If something is off, hand the agent the exact symptom.

## 6. Persistence

State lives in PostgreSQL, so restarting loses nothing. Schema changes are forward-only SQL files in `db/migrations/`, never edits to old ones. After a migration run `npm run docs:data-model`. The database is chosen by `DATABASE_URL`; tests use `slotflow_test`.

Check: stop `make run`, start it again, and confirm the data is still there.

## 7. Before every PR

```bash
make check
```

Runs typecheck, lint, i18n, tests, contract drift and data-model drift. Also `npx next build` for anything that touches routing or config. Then open the PR with `Closes #<n>` (issue first, branch, never push to `main`).

## Dev loop

Once the first version works, keep it healthy as it grows: one issue per change, a failing test before a bug fix, small commits (`Refs #<n>`), the spec updated with the code. Deployment, CI hardening and observability are tracked in `docs/infra/` and `.github/workflows/`.
