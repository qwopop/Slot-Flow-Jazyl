# What the gstack reviews changed

One place to see what each of the four gstack reviews changed, and what happened to every decision they raised. The reviews themselves are the record of the reasoning; this file only tracks the outcome. Status checked against `main` and the merged PRs on 16 December 2026 (#247).

The reviews ran on 15 December 2026 in this order: [office hours](office-hours.md) (#67), then the [CEO](ceo-review.md), [design](design-review.md) and [engineering](eng-review.md) reviews of the chosen approach (#68).

## Per review

| Review | Position before it | What it decided or changed | Status |
|---|---|---|---|
| [Office hours](office-hours.md) | The buyer was the small-business owner (PRD 1.0); "many people built a bot" counted as demand; fake-door prices of 9,900 ₸ and 24,900 ₸ for one business | The buyer is the agency or ad freelancer, per client account; only the 4 signed LOIs count as demand and nobody has paid; approach A, **agency mode lite**, chosen by the team: hide SlotFlow branding, a one-time owner sign-off on prices, an agency plan at 15,000 ₸ per client account, "My bots" as the client list | Buyer recorded in the PRD (section 1). Of approach A, branding and the agency plan shipped; the sign-off link is not built (below) |
| [CEO review](ceo-review.md) (HOLD SCOPE) | Approach A as four items; "hide branding" assumed SlotFlow branding on Instagram and WhatsApp replies | Branding exists only on the site and the widget, so item 1 was re-scoped, then widened after the agencies answered D1; the agency plan joins the existing pricing section with a database migration; hiding branding is team-granted, not self-serve; a price change after sign-off warns the agency but never stops the bot | Branding: shipped (#216, PR #217). Agency plan: shipped (#237, PR #238). Sign-off rules: waiting for the sign-off link |
| [Design review](design-review.md) | Rated 3/10: no screens, states or mobile layout for any of the four surfaces | Wireframe of the owner's approve page; every state (empty, error, success, changed) with its copy; the agency plan as a full-width row, not a fourth card; phone-first, accessible approve page | Agency row shipped as recommended (#237). The approve page is not built |
| [Engineering review](eng-review.md) | One PR of about 17 files | Split into two PRs (branding and agency plan first, sign-off second); compute "changed since approval" as a content digest on read, sharing the bot's price query; tests listed per behaviour | The split happened: white-label and the agency plan shipped as separate PRs (#217, #238). The sign-off digest is not built |

## Every decision

| ID | From | Decision | Recommendation | Outcome |
|---|---|---|---|---|
| D1 | CEO | Which logo did the 4 agencies mean? | Ask them first | **Answered 15 Dec:** the bot-creation page and the site logo. Built as a pilot-code agency link with no SlotFlow header, footer or logo on creation, dashboard and widget (#216, PR #217) |
| D2 | CEO | Does the bot keep answering when prices changed after approval? | Yes, with a dashboard warning | Recorded in the PRD (section 3); applies when the sign-off link is built |
| D3 | CEO | Self-serve hide branding? | No, team-set for pilots | **Done:** `hide_branding` is set only when a bot is created with a team-issued code from the `AGENCY_PILOT_CODES` secret (`src/server/branding.ts`); no admin route changes it |
| DR1 | Design | What the owner approves | Prices and business facts only | Recorded in the PRD (section 3); applies to the sign-off link |
| DR2 | Design | Where the agency plan goes | A full-width row under the three cards | **Done** as recommended (#237, `src/components/landing/PricingTiers.tsx`) |
| DR3 | Design | Any SlotFlow mark on the approve page? | None | Not built (sign-off link) |
| DR4 | Design | The "Something is wrong" action | WhatsApp to the agency's contact | Not built (sign-off link) |
| Structure | Engineering | One PR or two | Two | **Done in effect:** PR #217 (white-label) and PR #238 (agency plan); the sign-off link would be the next one |
| E1 | Engineering | How "changed since approval" is computed | Digest on read, sharing the bot's price query | Not built (sign-off link) |
| E2 | Engineering | Keep the plan list and the database checks in step | A test over every paid plan | **Partly:** migration `015_agency_plan.sql` widened both checks, and `tests/funnel.test.ts` stores an agency click and pilot request; there is no single test over every value of `PAID_PLANS` |
| E3 | Engineering | What the digest covers | Content only, no ids or timestamps | Not built (sign-off link) |
| E4 | Engineering | Where the digest runs | The dashboard's info call only | Not built (sign-off link) |

## Cut by the reviews (still out)

From the CEO and engineering reviews' "NOT in scope", all still true on `main`: no agency login or workspace (it would break the no-accounts decision, ADR 0002), no real billing (the agency plan is a "Join the pilot" request), no cross-device "My bots", no gating of replies on approval, no custom domains or agency logos in the widget.

## Still open

- **The owner sign-off link** (approach A item 2, with D2, DR1, DR3, DR4 and E1-E4). It is in the PRD as planned, and no issue tracks it yet.
- **The office-hours assignment and kill line:** one live client account for each of the 2 pilot agencies by 18 December, then after-hours leads counted by 25 December; success if 3 agencies pay by 31 December, kill the wedge if fewer than 2 do. Nobody has paid yet (#74, #75, #76).
- **Open questions from office hours:** how many trial bots answer real customers (needs a database count); one link per client or one list of all clients; who pays, the agency or its client.
