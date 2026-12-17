# SlotFlow: development summary (Part 2)

For grading, not for the 7-minute talk. State on 17 December 2026. Sources: `docs/specs/`, `docs/agents/`, `orchestrator/`, `.agents/skills/`.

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
    G --> QA["5. Automated proof<br/>typecheck, lint, knip, API drift,<br/>i18n, 459 tests, Playwright E2E,<br/>gitleaks, Semgrep, CodeQL, Trivy"]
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
   - **Tests:** 65 orchestrator tests run against fakes.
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

## Real orchestrator runs (#61, 17 December 2026)

Four real runs with headless Claude Code agents and the full QA gate (typecheck, lint, knip, API drift, i18n, security scan, 459 unit/integration tests, 28 Playwright e2e tests). Traces: [`docs/agents/runs/`](../docs/agents/runs/); table: [`FINOPS.generated.md`](../docs/agents/FINOPS.generated.md).

| Run | Issue (created by intake) | Path through the graph | Result | Cost |
|---|---|---|---|---|
| run-mxr7srhd-a95eb4 | #270 night conversations answered by the bot | intake → pm → eng_review (sent back) → pm → eng_review → dev → qa ✗ typecheck → dev → qa ✗ tests → dev → qa ✗ e2e → dev → qa ✓ → redteam (4 low/medium) → deploy_dev → promote | **PR [#271](https://github.com/qwopop/Slot-Flow-Jazyl/pull/271)**, awaiting human approval | $3.46 |
| run-mxr7l9hj-73d7ab | #267 after-hours stat | intake → pm → eng_review ✗ → pm → eng_review ✗ | escalated: would duplicate the `night` figure | $1.70 |
| run-mxr8ay9e-4df5e5 | #272 reply-time median / p90 | same | escalated: wrong p90 in an acceptance criterion | $1.49 |
| run-mxr8i7zc-e55e55 | #274 help text on analytics tiles | same | escalated after two rewrites | $1.65 |

**$/feature: $8.30** (total spend / shipped). The QA loop retried three times with the exact failure each time and then passed, and no run exceeded its $4 cap.

## Phone-to-dev: runs that happened (17 December)

Feature requests sent from a phone became `phone-triggered` issues, accepted by the intake agent and run through the orchestrator:

| Issue | Request | Result |
|---|---|---|
| [#287](https://github.com/qwopop/Slot-Flow-Jazyl/issues/287) (also #286, #294 for the same request) | localized "Back to top" link in the landing footer; orchestrator run `run-mxrdzb46-4a9f6d` | merged in PR [#342](https://github.com/qwopop/Slot-Flow-Jazyl/pull/342) |
| [#299](https://github.com/qwopop/Slot-Flow-Jazyl/issues/299) | darker hero button for 4.5:1 contrast; the bot opened PR [#326](https://github.com/qwopop/Slot-Flow-Jazyl/pull/326) (QA retried once, red-team 3 low/medium findings, $2.68), which was closed without merge | the change shipped in PR [#349](https://github.com/qwopop/Slot-Flow-Jazyl/pull/349) |
| [#359](https://github.com/qwopop/Slot-Flow-Jazyl/issues/359), [#360](https://github.com/qwopop/Slot-Flow-Jazyl/issues/360) | green hero button | open |

The bot itself came in with #157 and was hardened in #222; #329 moved speech-to-text to a faster model. ### Telegram chat screenshots (17 December)

| File | What it shows |
|---|---|
| [`01`](../docs/evidence/phone-to-dev/01-start-request-issue-299.jpg) | `/start`, the feature request as text, the intake agent creating issue #299 `[feature, ai-agent, phone-triggered]`, stage 2/8 |
| [`02`](../docs/evidence/phone-to-dev/02-stages-pr-checks-dev-url-cost.jpg) | stages 3/8 to 8/8 (a QA failure sent back to building, then red-team), issue #299, PR #326, the checks, the dev URL after merge, **2,685,812 tokens, $2.68** |
| [`03`](../docs/evidence/phone-to-dev/03-voice-request-necessity-questions.jpg) | a **voice** request, its transcript, and the necessity validator asking four clarifying questions before spending effort (78,409 tokens, $0.25) |
| [`04`](../docs/evidence/phone-to-dev/04-voice-answer-issue-360.jpg) | the **voice** answer, its transcript, and the request re-checked and filed as issue #360 |

Request 03-04 is the necessity-validation step: the bot pushed back and asked questions, and only the answer created the issue. Screenshot 02 ends with `Reply: approve <run id>`, the human approval gate before production. The issue text of each request is also in the issues themselves.

## Not done as of 17 December, 23:15

- **Production phone alert and On-Call packet (#52):** the alert rules exist; delivery to a phone is not wired in the cluster.
- **Cluster load above 10K (#55):** with the generator moved to GitHub runners, dev fails 16 % of requests at 10K and 42 % at 25K because the dev database restarts at its memory limit, and 50K was cancelled when prod went down; 75K-100K not run (see `docs/load-testing/REPORT.md`, "All 7 tiers at a glance" and "Root cause").

## Evidence still to add

- **Production phone alert** (#52): a live alert with the On-Call packet. Needs the Telegram alert secret in the cluster.
