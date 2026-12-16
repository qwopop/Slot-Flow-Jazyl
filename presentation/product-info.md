# SlotFlow: product summary (Part 1)

For grading, not for the 7-minute talk. Every number links to its source in `docs/product/`. State on 15 December 2026.

## Origin and track

- **Track A.** Reference: **ConvertLabs** on TrustMRR, booking and marketing for home-service businesses in the US. $27,525 MRR, verified with Stripe, 465 subscriptions, plans $67-397 a month (read 15 Dec 2026, [`PRD.md`](../docs/specs/PRD.md)).
- **Our edition:** the AI-native Kazakhstan version. Kazakhstan businesses sell in Instagram, WhatsApp and Telegram, in Kazakh and Russian, and often answer by hand. Instead of a booking back office the owner runs, SlotFlow is an assistant that answers and books inside those messengers.
- **Starting idea:** the owner describes the business in one line and gets a bot that answers from their own price list, books, and hands over to a human.

## How we validated

| Step | What we did | Output |
|---|---|---|
| gstack | `/office-hours`, `/plan-ceo-review`, `/plan-design-review`, `/plan-eng-review` on the team's real answers | [`office-hours.md`](../docs/product/office-hours.md), [`ceo-review.md`](../docs/product/ceo-review.md), [`design-review.md`](../docs/product/design-review.md), [`eng-review.md`](../docs/product/eng-review.md) |
| Mom Test interviews | **18** strangers in **15** Kazakhstan cities, past behaviour first, pitch only at the end | [`cusdev-script.md`](../docs/product/cusdev-script.md), [`cusdev-log.md`](../docs/product/cusdev-log.md), [`cusdev-synthesis.md`](../docs/product/cusdev-synthesis.md) |
| Competitive teardown | Wazzup, Chatfuel, Umnico, plus YCLIENTS/Altegio, Dikidi and a local AI bot; kill / pivot criteria set before the interviews | [`competitive-teardown.md`](../docs/product/competitive-teardown.md) |
| AI-era proofs | Anti-wrapper test, 4 signed LOIs, fake-door pricing | [`validation-proof.md`](../docs/product/validation-proof.md) |

## What the interviews found

**Who we reached:** all 18 are marketing agencies and ad freelancers that run ads for small businesses and answer, or fail to answer, the messages those ads bring.

| Pain | Count | Strongest quote |
|---|---|---|
| A lead is lost because nobody answers in time | **10 of 18** told a specific lost customer, 5 in the evening or at a weekend | "Мы приводим заявку, а дальше она умирает в CRM." (#2) |
| The automation they have answers wrongly or not at all | **7 of 18**; **16 of 18** unhappy with their current tool | "Пишет красиво, но цены придумывает и не записывает на приём." (#5) |
| The agency takes the blame and loses the client | #1, #2, #5, #17 | |

**Kill gate:** pain passes (18), gap passes (1 happy tool user), willingness to pay passes narrowly (4 LOIs, gate 3). The trust signal (10 of 18 want the owner to approve prices) is met by a one-time sign-off, not by approving every reply.

## What changed because of the pushback

| Before | After |
|---|---|
| Buyer: the small-business owner | **Buyer: the agency**, paying per client account; the owner approves prices once |
| Free product; fake-door test prices 9,900 / 24,900 ₸ per business | **15,000 ₸ per client account per month** (median stated price; the 4 LOIs: 8,000-30,000 ₸) |
| "Many people created bots" counted as demand | Only signed LOIs count; bot creation is activation |
| Generic assistant for every niche | **Wedge:** an after-hours bot per client account, Instagram and WhatsApp, Kazakh and Russian, only approved prices |
| SlotFlow branding everywhere | White-label for agencies: no logo on creation, dashboard and widget (asked by 4 agencies) |

The PRD records each change: 1.1.0 agency buyer, 1.1.1 nobody has paid, 1.2.0 white-label, 1.3.0 Track A.

## Traction (honest)

| Signal | Number | Source |
|---|---|---|
| Interviews with strangers | 18 | `cusdev-log.md` |
| Signed letters of intent | **4**, naming 9-21 client accounts; 135,000-315,000 ₸ a month at 15,000 ₸ if all convert | `validation-proof.md`, #200 |
| Agreed pilots (not paid) | 2 (Atyrau clinics, Semey dental) | `office-hours.md` |
| Agencies that built a bot in the free trial | 14+; testers said it works; live use with real customers not yet counted | `cusdev-log.md` |
| Paying customers | **0** | |
| Fake-door clicks and pilot requests | to be filled from production | `validation-proof.md` |

**Next:** the 2 pilot agencies live by 18 December, after-hours leads counted by 25 December. **Success:** 3 agencies paying by 31 December. **Kill the wedge:** fewer than 2 paying by then.

## Unit economics (model)

Per client account at the median volume the agencies stated (75 messages a day), the AI costs about $3.60 a month on the default model ($0.50–0.90 on cheaper models), plus $0.30–0.90 of infrastructure from 1K to 100K accounts. At the decided 15,000 ₸ that leaves about 85 % gross margin (over 70 % even at the lowest LOI price, 8,000 ₸), and a 6-month payback allows up to about 76,000 ₸ of acquisition cost per account. CAC itself is unknown until outreach runs. The volumes are stated, not measured, until the pilots report real usage ([`unit-economics.md`](../docs/product/unit-economics.md), #76).

## Not done yet

- **Feedback-to-ship cycles:** 0 of 3 ([`ship-cycles.md`](../docs/product/ship-cycles.md), #77).
- **External users:** 20 external users or 5 active pilots not yet proven with funnel numbers (#75).
- **Not run:** concierge pilot with 5 businesses (#72), 100-message outreach (#73).
