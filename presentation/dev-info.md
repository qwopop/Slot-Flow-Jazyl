# SlotFlow: development summary (Part 2)

For grading, not for the 7-minute talk. State on 15 December 2026. Sources: `docs/specs/`, `docs/agents/`, `orchestrator/`, `.agents/skills/`.

## Application architecture

```mermaid
flowchart LR
    C["Customer<br/>Telegram, WhatsApp, Instagram,<br/>Messenger, Viber, email, website chat"] --> A["Channel adapters<br/>signed webhooks, polling, IMAP"]
    A --> Q[("PostgreSQL 16 + pgvector<br/>data, RAG, job queue, rate limits")]
    Q --> W["Worker<br/>reply pipeline, follow-ups,<br/>indexing, CRM syncs"]
    W --> L["LLM providers with fallback<br/>OpenAI, Gemini, OpenRouter, Groq"]
    W --> I["Integrations<br/>Google Sheets, Airtable,<br/>amoCRM, Bitrix24"]
    W --> A
    O["Owner dashboard (Next.js 16)<br/>private admin link, en/kk/ru"] <--> Q
```

| Decision | Why | ADR |
|---|---|---|
| Job queue, cache and rate limits in Postgres | One database to run; `FOR UPDATE SKIP LOCKED` queue | 0001, 0009 |
| Admin link, no accounts | Owners won't create another account | 0002 |
| LLM fallback across 4 providers | A provider outage or quota never stops replies | 0003 |
| RAG in pgvector | No extra vector service | 0004 |
| OpenAPI is the source of truth | Typed client generated; CI fails on drift | 0005 |
| Booking under an advisory lock | No double booking under concurrency | 0006 |
| PgBouncer transaction pooling | Connections at 10K-100K users | 0007 |

## The AI-native pipeline

```mermaid
flowchart LR
    S["1. Specs<br/>PRD, ARCHITECTURE,<br/>DATA_MODEL, openapi.yaml, ADRs<br/>(versioned, hash-checked)"] --> H["2. Context harness<br/>CLAUDE.md / AGENTS.md,<br/>exact commands, rules"]
    H --> K["3. Skills<br/>3 custom + 11 from GitHub"]
    K --> G["4. Orchestrator graph<br/>intake -> PM -> eng review -><br/>repro -> dev -> QA -> red-team -><br/>deploy dev -> approval"]
    G --> QA["5. Automated proof<br/>typecheck, lint, knip, API drift,<br/>i18n, 394 tests, Playwright E2E,<br/>gitleaks, Semgrep, CodeQL, Trivy"]
    QA --> M["6. Phone + CI/CD<br/>Telegram text/voice -> orchestrator;<br/>merge -> auto-deploy dev.slotflow.kz;<br/>prod behind approval"]
```

1. **Specs:** `docs/specs/` holds the PRD (now 1.3.0), the architecture, a generated data model and `openapi.yaml`. Each spec has a version and a content hash in `docs/specs/CHANGELOG.md`; CI fails if a spec changes without a version bump. `src/lib/api-types.ts` is generated from the OpenAPI file, and `npm run api:check` fails on drift.
2. **Context:** `CLAUDE.md` / `AGENTS.md` give the exact build, lint and test commands, the folder map, the rules (issue first, no secrets, tests prove it, three languages) and the gstack setup.
3. **Skills** ([`SKILLS_INVENTORY.md`](../docs/agents/SKILLS_INVENTORY.md)):
   - **Custom:** `ship-check` (the pre-PR gate), `add-channel` (used to build Viber), `add-integration` (used to build Airtable). Their trigger rate was measured with `skill-creator`.
   - **From GitHub:** 11, each with evidence: superpowers (review, debugging, TDD, verification, plans), Anthropic skills (webapp-testing, mcp-builder, frontend-design, skill-creator) and gstack.
4. **Orchestrator** ([`ORCHESTRATOR.md`](../docs/agents/ORCHESTRATOR.md)): a deterministic state graph in TypeScript that drives headless Claude Code agents. Each run starts from a labeled GitHub issue, which intake creates.
   - **Isolation:** each run works in its own git worktree, on an `ai/*` branch only.
   - **Budgets:** 40 steps, 400k tokens, $5, 60 minutes and 3 QA retries per run.
   - **Bugs:** a reproducing test must fail first and then pass unchanged.
   - **Red-team node:** probes IDOR, auth, injection, races and rate-limit bypass.
   - **Durable runs:** `state.json` and `trace.jsonl` record timings, tokens and cost per step.
   - **Tests:** 49 orchestrator tests run against fakes.
5. **Quality gates** ([`QUALITY_GATES.md`](../docs/infra/QUALITY_GATES.md)): no `any`, a complexity ceiling, dead-code detection, secret scanning on the full history, SAST and image CVEs. **Evals:** 20 golden cases in en, ru and kk; a reply may not contain a number that is not in the business data ([`EVALS.md`](../docs/agents/EVALS.md)).
6. **Phone and CI/CD:** a private Telegram bot accepts text or voice (speech-to-text), runs the graph and reports each stage, the PR, the checks and the cost back to the phone. Every merge to `main` builds, scans and deploys `dev.slotflow.kz`, and a failed rollout rolls back. Production needs a manual start and approval.

## External APIs (at least 3, resilient)

| API | Used for |
|---|---|
| Telegram Bot API, WhatsApp Cloud API, Meta (Instagram, Messenger), Viber | customer channels; webhook signatures verified |
| OpenAI, Gemini, OpenRouter, Groq | replies, with automatic fallback |
| Google Sheets, Airtable, amoCRM, Bitrix24 | lead sync |

Every outside call goes through `src/server/resilience.ts`:
- timeouts;
- bounded retries with exponential backoff and full jitter;
- a per-host circuit breaker.

Webhooks are idempotent. CI tests run only against injected fakes (`setSheetsFetch`, `setAmoFetch`, ...), never against live networks.

## Issue discipline

Every change starts from a labeled issue. Commits say `Refs #n`, and PRs say `Closes #n` and carry an "Engineer: implemented" and a "QA: PASS" comment with evidence. Recent examples: #193 (gstack and interviews), #194 (load tests), #203 (gstack install, plus a rate-limit test bug fixed test-first under #204).

## Evidence still to add

These need real runs, so nothing is filled in here yet:

- **Real orchestrator runs on at least 3 features** (#61): the `trace.jsonl` of each run, its PR link and the `$/feature` from `npm run orchestrator -- finops`. So far no real run has happened; the graph is proven only by tests against fakes.
- **Phone-to-dev** (#62): a voice or text request from Telegram that reaches `dev.slotflow.kz`, with chat screenshots, the `phone-triggered` issue and the merged PR.
- **Production phone alert** (#52): a live alert with the On-Call packet, shown at the game day (#56).
