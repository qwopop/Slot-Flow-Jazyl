# Red-team report

What SlotFlow is attacked with, what held, and what this does not cover. Updated 2026-12-15 (#208).

## 1. Adversarial test suite (`tests/redteam.test.ts`, #149)

The suite calls the real route handlers against a real Postgres, as an attacker would. Every test asserts that the attack **fails**; each hole it found got its own bug issue and a failing test before the fix (commit `faedbf1`: #152 another tenant's follow-ups, #153 NUL character, #154 `X-Forwarded-For`). The test titles cite #19 to #21, their numbers in the earlier `qwopop/slot-flow` repository. It runs in CI on every push (`npm test`).

| Attack | Tests | What is asserted |
|---|---|---|
| Tenant isolation (IDOR) | 2 | Owner A cannot read or change any of tenant B's records through any admin route that takes an id; list endpoints return only the caller's rows |
| Authentication | 4 | Missing, malformed, forged and other-format tokens are refused on the dashboard API and the public REST API; the token is not accepted in the URL and its stored hash is not usable as a token; a rotated token stops working at once; the token is never stored or returned in clear text |
| Injection | 4 | SQL injection through query parameters and bodies is inert; SQL and script payloads through the public widget are stored as plain text; a NUL character from any channel is stripped instead of crashing delivery (#153); the widget rejects oversize, malformed and guessed input |
| Webhook forgery | 3 | Telegram: a wrong or missing secret is refused and nothing is stored, and one bot's secret does not open another bot's webhook; WhatsApp/Meta: unsigned, wrongly signed and tampered bodies are refused. Viber forgery is covered in `tests/viber.test.ts` |
| Rate limits and races | 4 | Invented `X-Forwarded-For` entries cannot dodge a per-IP limit behind our proxy (#154); 50 parallel requests never exceed a limit; the daily AI quota cannot be overdrawn by simultaneous messages; public bot creation refuses a missing or forged captcha and creates nothing |

Last local run, 2026-12-15, Postgres 16 with pgvector:

```text
npx vitest run tests/redteam.test.ts tests/viber.test.ts
 Test Files  2 passed (2)
      Tests  31 passed (31)
```

## 2. Route access review (`access-reviewer` skill)

`node .agents/skills/access-reviewer/scripts/review-routes.mjs` maps every handler in `src/app/api` to its guard or to a reasoned entry on the public list, and fails on anything else. Result on 2026-12-15: **30 handlers, 0 unreviewed**; each guard was then followed into the code it calls. Full output and the hand checks: [`skill-evidence/access-reviewer-routes.md`](skill-evidence/access-reviewer-routes.md). No hole was found. Two observations, neither a vulnerability: `/api/admin/*` relies on the 43+ character token and the ingress rate limit rather than a limit in the route, and `/api/health` names the AI provider in use.

## 3. In the agent graph

The orchestrator has a `redteam` node after QA (#65): it probes each generated change with concrete attacks and writes its findings into the PR; a confirmed hole goes back to `dev` as a failing test (`docs/agents/ORCHESTRATOR.md`).

## Limits

- The suite tests the handlers in-process. It does not go through the ingress, TLS, Cloudflare or the browser, and no penetration test was run against the live cluster.
- The access review is a textual map plus hand checks of each guard; it does not cover pages, server actions or the worker, and it does not prove a guard is correct.
- Not covered by any test here: denial of service beyond the rate limits, the LLM being talked into leaking another tenant's data, supply-chain attacks (CodeQL, Trivy, `npm audit` and Semgrep cover parts of that, see `docs/infra/SECURITY_SCANNING.md`).

This is a record of what was tested, not a security certification.
