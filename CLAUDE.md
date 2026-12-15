# SlotFlow — agent and contributor harness

Read `AGENTS.md` first: this repo uses a Next.js version with breaking changes, and its docs live in `node_modules/next/dist/docs/`.

## What this is
AI sales assistant for messengers (Telegram, WhatsApp, Instagram, Messenger, email, website chat) for small businesses in Kazakhstan/CIS. Next.js 16 web app + a separate worker process, PostgreSQL 16 (+pgvector), a Postgres-backed job queue.

## Commands (run before every PR)
```bash
npm run typecheck      # next typegen + tsc --noEmit (typegen creates the PageProps types a fresh checkout lacks)
npm run lint           # eslint (no `any`)
npm run knip           # dead code / unused dependencies (complexity ceiling is part of npm run lint)
npm run api:check      # src/lib/api-types.ts must match docs/specs/openapi.yaml (npm run api:types regenerates)
npm run docs:data-model   # regenerate docs/specs/DATA_MODEL.md after a migration (tests/data-model.test.ts fails if stale)
npm run i18n:check     # en/kk/ru dictionaries must have identical keys
npm test               # vitest, needs Postgres: slotflow_test (see tests/setup.ts)
npx next build
npm run db:migrate     # forward-only SQL migrations in db/migrations/
npm run dev:all        # web :3000 + worker
```

## Layout
- `src/app/` pages and API routes · `src/components/` UI (dashboard in `components/dashboard/`)
- `src/server/engine/` message pipeline · `src/server/channels/` channel adapters · `src/server/integrations/` Sheets, amoCRM, Bitrix24
- `src/server/llm/` providers (OpenAI, Gemini, OpenRouter, Groq) with automatic fallback
- `src/worker/` job runner · `src/server/queue.ts` job types · `db/migrations/` schema
- `src/i18n/dictionaries/` en, kk, ru (all three are required for every user-facing string)
- `orchestrator/` agent graph (intake → PM → architect → dev → QA → PR) and the phone/Telegram trigger; independent of `src/`, see `docs/agents/ORCHESTRATOR.md`
- `e2e/` Playwright browser tests (`npm run e2e`, see `docs/infra/E2E.md`)
- `docs/` specs, product evidence, agent harness, infra, load tests; team roles and the commit-to-issue map in `docs/process/` · `.agents/skills/` custom skills

## Rules
1. **Issue first.** Every change starts from a labeled GitHub Issue (labels: `product`, `spec`, `feature`, `bug`, `ai-agent`, `skills`, `e2e-test`, `integration-test`, `load-test`, `infra`, `security`, `phone-triggered`, ...). Work on a branch, never push to `main` directly; the PR says `Closes #<n>`.
2. **No secrets in git.** Never commit `.env*` (only `.env.example`), keys, tokens or passwords. CI runs gitleaks on the full history. `ENCRYPTION_KEY` must never be renamed or changed once data exists.
3. **Tests prove it.** New behaviour needs a test; external services are tested against injected fakes (`setSheetsFetch`, `setAmoFetch`, ...), never live networks. A bug gets a failing reproducing test first.
4. **Contract changes** update `docs/specs/openapi.yaml` in the same PR and run `npm run api:types` (CI runs `npm run api:check` and `tests/openapi.test.ts`); migrations are forward-only.
5. **Three languages.** Add every new string to en, kk and ru.

## Conventions
- Integrations follow one pattern: table(s) + module in `src/server/integrations/` + job type + admin routes in `admin-api.ts` + panel in `IntegrationsTab.tsx` + i18n + tests; lead changes call `leadChanged(projectId, leadId)`.
- Project skills in `.agents/skills/`: new messenger channel -> `add-channel`; new CRM/spreadsheet integration -> `add-integration`; the pre-PR gate -> `ship-check`; a new or changed API route or webhook -> `access-reviewer`; an alert, an outage or a drill -> `incident-triage`. Open the skill before starting; agents rarely find them on their own (`docs/agents/skill-evidence/skill-creator-triggering.md`).
- Env precedence: `.env.local` overrides `.env`. Do not name functions `use*` unless they are React hooks (lint).
- Commits: imperative subject, explain why in the body, reference the issue (`Refs #12`).

<!-- gstack:begin team-init hash:3086764f586cdc19d12b48a8ec7410d86d31e96f -->
## gstack (recommended)

This project uses [gstack](https://github.com/garrytan/gstack) for AI-assisted workflows.
Install it for the best experience:

```bash
git clone --depth 1 https://github.com/garrytan/gstack.git ~/.claude/skills/gstack
cd ~/.claude/skills/gstack && ./setup --team
```

Default install includes the Core-10 skills (such as /review, /qa, and /gstack-ship); your AI coding tool lists installed skills automatically.
If the optional browser pack is installed (`./setup --pack browser`), use /browse for web browsing (Aside first, the bundled gstack browser as fallback). Use ~/.claude/skills/gstack/... for gstack file paths.
<!-- gstack:end team-init -->
