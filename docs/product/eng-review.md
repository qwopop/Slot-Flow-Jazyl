# Engineering review: agency mode lite (gstack `/plan-eng-review`)

Plan under review: approach A from [`office-hours.md`](office-hours.md), with the changes from [`ceo-review.md`](ceo-review.md) and [`design-review.md`](design-review.md). Review only, no code changed. Refs #68.

gstack ran in degraded mode: `gstack-plan-reality` and telemetry were not run (reality rows worked by hand), and web research was skipped ("Search unavailable — proceeding with in-distribution knowledge only"). The patterns used here already exist in this repo.

## Scope challenge

### What already solves each sub-problem

| Sub-problem | Existing code |
|---|---|
| Widget footer | `src/components/widget/WidgetChat.tsx:172`; config from `widgetPublicConfig` (`src/server/channels/web.ts:72`) |
| Read-only token route | `src/app/api/ical/[token]/route.ts` (format check, 404 on miss) |
| Price list writers | `PUT prices` replaces all rows in one transaction (`src/server/admin-api.ts:153-155`); `create-project.ts:76` inserts the first list |
| Business facts | `business_info` jsonb, validated at `admin-api.ts:64` |
| Plans | `PLANS` / `PAID_PLANS` (`src/server/engine/funnel.ts:8-9`), DB CHECKs (`db/migrations/011_funnel.sql:9,22`), cards (`PricingTiers.tsx:59`) |

### Complexity

Estimated changed files: about 17 (1 migration, `projects.ts`, `admin-api.ts`, one new `signoff.ts`, approve page, approve route, `web.ts`, `WidgetChat.tsx`, `PricingTiers.tsx`, `funnel.ts`, 3 dictionaries, `openapi.yaml`, `api-types.ts`, `DATA_MODEL.md`, plus tests). One new module. That trips gstack's complexity gate (8 or more files).

**Structure question (`plan-eng-review-structure`).** Same features, two arrangements:

| | Arrangement | Files per PR | Why |
|---|---|---|---|
| Original | one PR with all four items | ~17 | one review |
| **Smaller (recommended)** | **PR 1:** hide branding + agency plan (no new module). **PR 2:** sign-off link | ~9 and ~10 | PR 1 can ship within 24 hours of the agencies' request, which is the course's feedback-to-ship cycle; PR 2 carries all the new state |

Both keep the same features, contracts and tests. Pending remedies not decided here: E1-E4. **Awaiting the team's answer.**

### Reality rows

```
REALITY: premise-table     pass     branding sits in the site header/footer and the widget footer; D1 answered: creation page + site logo  src/app/[lang]/layout.tsx:32
REALITY: already-done      pass     no sign-off, hide_branding or agency plan exists on main                                  src/server/engine/funnel.ts:8
REALITY: surface-check     finding  price list is replaced wholesale, so row ids cannot identify an approved list              src/server/admin-api.ts:153
REALITY: binding-decisions pass     no accounts (ADR 0002) kept; HOLD SCOPE (team)                                            docs/adr/0002-admin-link-no-accounts.md
REALITY: numbers           pass     15,000 KZT = median stated price (backed: 22,500); 300-item cap on price list                           src/server/engine/context.ts:64
REALITY: deferred-asks     pass     #68 asks for the reviews only                                                             docs/product/office-hours.md
REALITY: pr-count          finding  1 PR as planned, 2 recommended                                                            -
REALITY: transaction-semantics pass approve is one UPDATE with a hash compare                                                -
```

## 1. Architecture

**Two shapes for "changed since approval".**

- **Shape 1, flag on write:** every writer (`PUT prices`, settings `PATCH`, `create-project`, and the MCP tools that call them) sets `signoff_stale = true`. Three writers today, more later; any new writer that forgets leaves a stale "approved". Red flags: split ownership (5), hand-synced list (8).
- **Shape 2, digest on read (recommended):** one module `src/server/signoff.ts` owns `signoffSnapshot(projectId)`, which reads the price list as `context.ts:64` does plus the approved business facts, and `digest(snapshot)` (SHA-256 of a canonical JSON of name, price, duration, description, sorted as the bot sees them). Approval stores the digest; the dashboard compares stored to current. No writer needs to know. Deep module: two functions hide the snapshot rules.

**E1 (recommended):** shape 2. The snapshot must use the same query and order as the bot's prompt (`context.ts:64`), or the owner approves a list the bot does not quote. Extract that query into `signoff.ts` and call it from `context.ts`, so there is one definition.

```
PUT prices / PATCH settings / create-project      (unchanged)
                 |
             price_items, business_info
                 |
     signoff.ts: snapshot(projectId) ---> digest()
        |                 |                   |
  context.ts (prompt)  approve page/route   dashboard info: approved | changed | never
                          |
               projects.signoff_digest, signoff_approved_at
```

Failure in production: an owner opens the link in an old tab after the agency edited prices. Handled by sending the digest shown with the POST and rejecting a mismatch with 409.

## 2. Code quality

- **E2:** `funnel.ts:8-9` and the two DB CHECKs are a hand-synced list of plans. Adding `agency` touches both; add a test that inserts every value of `PAID_PLANS` into `pilot_requests`, so the next plan cannot drift.
- Approve route copies the `api/ical` token check (`/^[A-Za-z0-9_-]{16,64}$/`); keep that regex in one exported constant used by both.
- No new method needs more than 5 branches.

## 3. Tests

```
NEW                                      TEST (type)                        REJECTS
hide_branding=true hides footer          widget.test.ts (unit)              footer still shown
hide_branding not settable publicly      admin route test (integration)     customer toggling it
agency link with valid pilot code         layout test (unit)                 SlotFlow logo on /create
wrong or missing pilot code              layout test (unit)                 free white-label by editing a URL
hide_branding dashboard                  layout test (unit)                 SlotFlow header on /bot/[token]
agency plan stored                       funnel.test.ts (integration)       CHECK violation
digest stable across PUT prices replace  signoff.test.ts (integration)      false "changed" after same list re-saved
digest changes on price edit             signoff.test.ts                    stale "approved"
approve with old digest -> 409           signoff.test.ts                    approving an unseen list
unknown / malformed token -> 404         signoff.test.ts                    guessing
regenerate token kills old link          signoff.test.ts                    leaked link living forever
prompt and approve page use one query    signoff.test.ts                    owner approves a list the bot doesn't quote
```

- **E3:** the "digest stable across replace" test is the 2am-Friday test: `PUT prices` deletes and re-inserts rows, so any digest over ids or timestamps would flip to "changed" on every save.
- E2E: one Playwright test on the approve page at a phone viewport (the owner's path), added to `e2e/`.
- Evals: the prompt text does not change; extracting the price query must keep `tests/evals.test.ts` green.

## 4. Performance

One unique-index lookup by token; snapshot of at most 300 rows, hashed on each dashboard load. **E4:** compute the digest only in the `info` call the dashboard already makes, not per message. No other issues found.

## NOT in scope

Agency accounts or workspace, billing, cross-device "My bots", gating replies on approval, custom domains, web research on alternatives.

## Decisions

| ID | Decision | Recommendation | Status |
|---|---|---|---|
| structure | One PR or two | Two: branding + agency plan first, sign-off second | **awaiting team** |
| E1 | How "changed since approval" is computed | Digest on read in `signoff.ts`, shared with the prompt query | pending |
| E2 | Plan list drift | Test every `PAID_PLANS` value against the DB | pending |
| E3 | Digest content | Content only (no ids, no timestamps) | pending |
| E4 | Where the digest runs | Dashboard `info` only | pending |

Scope challenge result: **scope accepted as-is** (HOLD SCOPE); arrangement pending the structure answer.
