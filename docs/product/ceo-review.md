# CEO review: agency mode lite (gstack `/plan-ceo-review`)

Plan under review: approach A from [`office-hours.md`](office-hours.md). Mode: **HOLD SCOPE** (team's choice, 15 December 2026): no expansions; the review hardens the accepted plan. Depth: implementation-ready. Review only, no code changed. Refs #68.

gstack ran in degraded mode: its helper scripts (`gstack-plan-reality`, telemetry, the CEO-plan archive) were not run, so the reality rows below were worked by hand against the code.

## Plan as accepted

1. Per-bot option to hide SlotFlow branding. **Widened after D1 was answered:** the bot-creation page, the bot's dashboard and the website widget, all without the SlotFlow logo (see "D1 answered" below).
2. A read-only link the business owner opens to approve the price list and wording.
3. An agency pricing section at 15,000 ₸ per client account.
4. The existing "My bots" list as the agency's client list.

## What the review changed

| # | Finding | Severity | Change to the plan |
|---|---|---|---|
| C1 | Instagram and WhatsApp replies carry **no** SlotFlow branding today; the only "Made with SlotFlow" is the website chat widget footer (`src/components/widget/WidgetChat.tsx:172`). | **CRITICAL GAP** (premise) | Scope item 1 becomes: a per-bot `hide_branding` switch for the widget footer only. Before building, ask the 4 agencies which logo they meant (widget, the bot's create page, or the dashboard they show clients). If it is not the widget, item 1 changes and comes back for approval. **Answered (D1):** the bot-creation page and the site logo; item 1 widened with the team's approval. |
| C2 | A fake-door pricing section already exists: Pro 9,900 ₸ ("No Made with SlotFlow link"), Business 24,900 ₸ ("Several bots under one owner") (`src/i18n/dictionaries/en.ts:234-241`). A third, per-account 15,000 ₸ price beside them contradicts both. | **CRITICAL GAP** | Item 3 adds an `agency` plan to the same section rather than a new page, reusing its "Join the pilot" form. The database only accepts `pro` and `business` (`db/migrations/011_funnel.sql:9,22`), so a forward-only migration widens both CHECK constraints. |
| C3 | Hiding branding is listed as a paid Pro feature, but the plan has no billing. | WARNING | `hide_branding` is set by the team for pilot agencies (admin route), not self-serve, until billing exists. |
| C4 | The sign-off link has a precedent: the read-only calendar feed token (`projects.calendar_feed_token`, `src/app/api/ical/[token]/route.ts`), which 404s on a wrong token. | OK | Reuse that pattern: a second random token per project, regenerated from the dashboard. |
| C5 | Nothing says what happens when prices change after the owner approved them. | **CRITICAL GAP** | Store the approved snapshot's hash and time; any change to price items or wording marks the bot "changed since approval" in the dashboard. The bot keeps answering (gating replies would stop the after-hours service the agency pays for). |
| C6 | "My bots" lives in one browser's storage. An agency with 8 clients and several managers' phones will lose bots. | WARNING | Accepted as a known limit under HOLD SCOPE; the dashboard already shows each bot's admin link to copy. Cross-device lists are NOT in scope. |
| C7 | Inactive bots are deleted after 90 days. Customer messages count as activity (`src/server/engine/pipeline.ts:68`), so a live client bot is safe. | OK | None. |
| C8 | "Never invent prices" is already a hard rule in the reply prompt (`src/server/engine/context.ts:10`), and a price item without a price is marked "(price not specified)". | OK | Premise 3 is already met in code; the sign-off link makes the price list the business approved visible. |

## Step 0

**0A Premise.** The real problem is ad leads unanswered after hours, which costs the agency its client. The plan addresses that pain only indirectly: the after-hours bot already exists; approach A removes the reasons an agency would not resell it (branding, owner trust, price). Do-nothing cost: the 2 agreed pilots and 4 LOIs run on a product that shows another brand and has no sign-off, which is the objection 10 of 18 raised.

**0B Existing code leverage.**

| Sub-problem | Existing code | Reuse |
|---|---|---|
| Branding | `WidgetChat.tsx:172` footer link | add a condition |
| Owner sign-off | `calendar_feed_token` and `api/ical/[token]` | copy the token pattern |
| Price list shown to owner | `price_items` table, `context.ts:64` query | same query, read-only |
| Pricing section | `pricing` in all three dictionaries, `pilot_requests` | add one plan |
| Client list | `src/app/[lang]/my-bots/page.tsx` | unchanged |

Reality rows (worked by hand):

```
REALITY: premise-table   finding  1 of 5 premises contradicted by code (branding exists only in the widget)  src/components/widget/WidgetChat.tsx:172
REALITY: already-done    finding  "never invent prices" and the 90-day activity rule are already implemented     src/server/engine/context.ts:10
REALITY: surface-check   pass     widget, dashboard, pricing section and api/admin are the only surfaces touched  src/app/api/admin
REALITY: binding-decisions finding no accounts (ADR 0002) rules out an agency login                               docs/adr
REALITY: numbers         pass     15,000 KZT = median stated price; backed prices median 22,500 KZT              docs/product/cusdev-log.md
REALITY: deferred-asks   pass     no linked issue asks for more than approach A                                   docs/product/office-hours.md
REALITY: pr-count        pass     fits one PR                                                                     -
```

**0C Dream state.**

```
CURRENT                          THIS PLAN                           12-MONTH IDEAL
owner-direct product,     --->   agency can resell one bot    --->   agency workspace: all clients in one
SlotFlow footer on widget,       per client: no footer,               place, own domain, per-client billing,
fake-door Pro/Business           owner signs off prices once,         reports the agency sends its client
                                 agency plan at 15,000 KZT
```

The plan moves toward the ideal without the one-way door (accounts) that approach B needed.

**0E Mode.** HOLD SCOPE, chosen by the team. About 8 files change.

**0I Temporal interrogation.**

```
HOUR 1    migration: projects.hide_branding, projects.signoff_token, projects.signoff_approved_at,
          projects.signoff_hash; widen plan CHECKs to add 'agency'
HOUR 2-3  sign-off page and approve route; hash of price items + business_info wording
HOUR 4-5  widget reads hide_branding from its config; dashboard badge "changed since approval"
HOUR 6+   en/kk/ru strings, openapi.yaml, api:types, tests, DATA_MODEL.md
```

Human team: about 1.5 days. With Claude Code: about 3 hours.

## Review sections

**1 Architecture.** No new service. New surfaces: one public page and one POST route keyed by the sign-off token, one admin setting.

```
 business owner --signoff link--> /[lang]/approve/[token] --> price_items, business_info (read)
                                        | POST approve
                                        v
                               projects.signoff_hash, signoff_approved_at
 agency (admin link) --> dashboard --> badge: approved | changed since approval | never approved
 customer --> widget --> widget config (hide_branding) --> footer shown or not
```

Rollback: revert the deploy; the new columns are additive and ignored by old code.

**2 Error and rescue map.**

| Codepath | What can go wrong | Handling | User sees |
|---|---|---|---|
| GET approve page | malformed or unknown token | 404, as `api/ical` does | "Not found" |
| GET approve page | no price items | page says nothing to approve; approve button disabled | empty state |
| POST approve | token regenerated meanwhile | 404 | "This link was replaced, ask your agency" |
| POST approve | prices changed between view and click | compare the hash the page showed; 409 | "Prices changed, reload" |
| widget config | column missing during deploy | default `false` | footer shown |

**3 Security.** The sign-off token is a bearer secret in a URL: anyone with it sees the price list (already public through the bot) and can mark it approved. Likelihood low, impact low. Mitigations: random 32-byte token, regenerate button, approve is idempotent and logged with time. No personal data on the page. `hide_branding` is set only through the admin API, never the public widget.

**4 Data flow and edge cases.** Double click on approve: idempotent (same hash). Owner approves an old tab after the agency changed prices: 409 by hash. Empty price list: nothing to approve. Very long price list: the existing 300-item limit (`context.ts:64`) applies to the page too.

**5 Code quality.** Follow the existing token-route pattern; keep the hash function in one place, reused by the badge and the approve route. No findings beyond that.

**6 Tests.**

| Behaviour | Test | Rejects |
|---|---|---|
| hide_branding hides the footer | component test of `WidgetChat` | footer still rendered |
| unknown or malformed token | route test, 404 | approval by guessing |
| approve stores hash and time | integration test on `slotflow_test` | approval without a snapshot |
| price change after approval | integration test: approve, edit item, badge = changed | stale "approved" |
| stale tab | POST with old hash returns 409 | approving prices never shown |
| plan `agency` accepted | migration test, pilot request with plan agency | CHECK violation |

**7 Performance.** One indexed lookup by token (unique index, as `calendar_feed_token`). Hashing at most 300 rows. No issues found.

**8 Observability.** Log approve events with project id (no token). Funnel: add an `agency` plan value so pricing clicks are counted.

**9 Deployment.** Additive migration first, then code. Old pods ignore new columns. Smoke test: open an approve link on dev, approve, change a price, see the badge.

**10 Long-term trajectory.** Reversibility 4 of 5: columns stay if the feature goes. The sign-off token is the seed of the 12-month "client portal" without accounts.

**11 Design.** UI scope exists (approve page, dashboard badge, setting, pricing card). Handed to the design review: [`design-review.md`](design-review.md).

## D1 answered: what "hide branding" now covers

The team asked the 4 agencies on 15 December: they meant **the bot-creation page and the SlotFlow site logo**, not only the widget. Every page under `src/app/[lang]/` (including `/create` and the dashboard at `/bot/[token]`) is wrapped by the site header and footer with the SlotFlow logo (`src/app/[lang]/layout.tsx:32`). The team approved this scope:

| Surface | Today | After |
|---|---|---|
| Bot creation (`/create`) | site header and footer with the SlotFlow logo | opened from an **agency link** that carries a pilot code the team issues: no SlotFlow header, footer or logo |
| The bot's dashboard (`/bot/[token]`) | site header and footer | the bot's `hide_branding` hides them; the business name stands in their place |
| Website widget | "Made with SlotFlow" footer | hidden by the same `hide_branding` |

The pilot code keeps C3 true: logo-free bots are granted by the team, not by anyone who edits a URL. A bot created from an agency link gets `hide_branding = true`. Tests to add: the layout renders no SlotFlow logo for an agency-link creation and for a `hide_branding` dashboard; a wrong or missing pilot code shows the normal branded page.

## NOT in scope

- An agency login or workspace (breaks ADR 0002).
- Real billing (Kaspi or cards); the agency plan stays a "Join the pilot" request.
- Cross-device "My bots".
- Gating bot replies on approval.
- Custom domains or the agency's own logo in the widget.

## Decisions for the team

| ID | Decision | Recommendation | Status |
|---|---|---|---|
| D1 | Which logo did the 4 agencies mean? | Ask them before building item 1 | **answered 15 Dec:** the bot-creation page and the SlotFlow site logo; scope approved: creation + dashboard + widget |
| D2 | Does the bot keep answering when prices changed since approval? | Yes, with the dashboard badge | recommended |
| D3 | Self-serve hide_branding? | No, team-set for pilots until billing | recommended |
