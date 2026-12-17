# AI-era validation proof

Requirement 1.4 asks for at least 3 AI-era methods that prove demand and willingness to pay (#74). This file sums up each method we used, the evidence behind it and where that evidence lives. It adds nothing new: every number comes from a file in this folder.

| # | Method (requirement 1.4) | Status | Evidence |
|---|---|---|---|
| 1 | Anti-wrapper / "Kill-the-Prompt" test | **done**, now backed by interviews | [`anti-wrapper.md`](anti-wrapper.md), [`cusdev-synthesis.md`](cusdev-synthesis.md) |
| 6 | Pre-launch pricing and payment proof: at least 3 LOIs | **done**: 4 signed LOIs | [`cusdev-log.md`](cusdev-log.md) (#4, #8, #13, #18), #200 |
| 2 | Fake-door pricing page with real friction | **live; numbers to be filled from production** | [`funnel.md`](funnel.md), #38, `npm run funnel:report` |

Not used: concierge pilot (#72: 5 pilots agreed through 5 agencies on 17 Dec, none live yet; blockers per pilot in [`pilot-kit.md`](pilot-kit.md#evidence-table-fill-from-real-pilots)), pain mining of 100+ reviews, and the 100-message outreach (#73: 100 sent on 17 Dec, 19 replies, 6 tried the landing demo; landing and bot numbers pending the funnel report, see [`outreach-kit.md`](outreach-kit.md#tracking-table-fill-from-real-sends)).

## 1. Anti-wrapper test

**Claim:** an agency or a business cannot get SlotFlow's value by pasting a prompt into ChatGPT.

[`anti-wrapper.md`](anti-wrapper.md) lists what a business needs (answers inside Telegram, WhatsApp, Instagram and the website at any hour, memory per customer, real prices and calendar, booking without double booking, leads sent to a CRM, follow-ups, human takeover, isolation between businesses). For each need it points to the code and the test that does it in this repository.

**What the interviews added:** the argument was ours; the interviews tested it.

- 7 of 18 agencies already run automation that answers wrongly or not at all, including generative bots: "Пишет красиво, но цены придумывает и не записывает на приём." (#5, a price the bot invented was honoured at a loss). That is the paste-a-prompt failure the test predicts: good text, no access to real prices or the calendar.
- 16 of 18 are unhappy with the tool they use today, and the tools they name include ChatGPT wired through no-code automation (see `cusdev-synthesis.md`, "Assumptions checked").
- 10 of 18 want the business owner to approve prices and wording, which a pasted prompt has no place for. The product answers this with a one-time sign-off link (PRD 1.2.0).

**Still weak:** we have not timed a Zapier-plus-chatbot setup against SlotFlow, and a local Kazakhstan AI sales bot is a real competitor (#16 in the log).

## 6. Letters of intent

Four agencies signed a letter of intent after the interview. Terms as the team reported them on 15 December 2026 (#200); every price is per client account per month:

| Interview | Who | Price per client account | Client accounts named |
|---|---|---|---|
| #4 | ads freelancer for online shops, Karaganda | 8,000 ₸ | 2-3 |
| #8 | marketing agency, 5 staff, Oskemen | 25,000 ₸ | 2-5 |
| #13 | performance agency, 5 staff, Oral | 30,000 ₸ | 3-5 |
| #18 | SMM agency, 5 staff, Karaganda | 20,000 ₸, only if resold under the agency's own brand | 2-3, up to 5-8 |

Together: 9-21 client accounts; 196,000-459,000 ₸ a month at the letters' prices, or 135,000-315,000 ₸ at the planned 15,000 ₸. Three of the four are at or above 15,000 ₸. The requirement asks for at least 3.

**Still weak:** a letter is not a payment, and nobody has paid yet. Two more agencies (#5, #14) agreed to a pilot without paying. The kill line in [`office-hours.md`](office-hours.md) applies: fewer than 2 agencies paying by 31 December 2026.

## 2. Fake-door pricing

The landing page shows plans with prices: Pro 9,900 ₸ and Business 24,900 ₸ per business, and since 16 Dec a full-width **Agency** row at 15,000 ₸ per client account (#237, PR #238). A click on a paid plan is stored as `pricing_click` with the plan and the UTM source, and opens a form that stores the visitor's contact in `pilot_requests`: a high-intent action, not a newsletter signup. No payment is taken. Details and privacy rules: [`funnel.md`](funnel.md).

**Results:** to be filled from the production database by whoever has access:

```bash
DATABASE_URL=<prod> npm run funnel:report -- --days 30
```

| Since | Plan | Landing views | Paid-plan clicks (visitors) | Pilot requests | Click rate | Request rate |
|---|---|---|---|---|---|---|
| | Pro | | | | | |
| | Business | | | | | |
| | Agency (from 16 Dec) | | | | | |

Agency clicks only count from 16 Dec, when the row went live, so compare its rate against the landing views since then, not over the whole 30 days.

Until this table is filled, this method is implemented but not yet evidence.

## Pricing decision

The interviews moved the price from the fake-door test values (Pro 9,900 ₸, Business 24,900 ₸ a month per business) to **15,000 ₸ per client account per month, sold to the agency** (office hours, PRD 1.2.0). 15,000 ₸ is the median price the interviewees stated; the four LOI prices run from 8,000 to 30,000 ₸ (median 22,500 ₸), so it is a cautious starting price for the pilots to confirm. Since 16 Dec the landing page also shows the agency price (#237). Pro and Business stay as they were, so the fake door can compare agency intent against the per-business plans.
