# CusDev synthesis

Issue #71. Source: the 18 stranger interviews in [`cusdev-log.md`](cusdev-log.md) (10-15 December 2026), plus the team's answers of 15 December recorded there. Interview numbers (#n) refer to that log. Nothing here comes from anywhere else.

**Who was interviewed:** 18 marketing agencies and ad freelancers in 15 Kazakhstan cities. They run ads for small businesses and answer the resulting messages, or watch them go unanswered. No business owner was interviewed directly, so this synthesis says nothing tested about owners.

## Decision

**No product pivot; a buyer pivot.** The pain, the gap and willingness to pay pass the kill gate, so the product stays an AI assistant that answers and books in messengers. The buyer changes from the small-business owner to **the agency that runs the owner's ads**, paying per client account. The trust gate is flagged by the scoring script but not triggered as the kill criteria define it (see "Kill / pivot check").

The weakest point is money: **nobody has paid yet.** Demand rests on 4 signed letters of intent, one more than the gate needs.

## Top 3 validated pains

| # | Pain | Evidence | Strongest quote |
|---|---|---|---|
| 1 | **A lead is lost because nobody answers in time.** Ads keep running in the evening and at weekends; the people who answer don't. | 10 of 18 told a specific lost customer: #1, #2, #4, #6, #8, #9, #13, #14, #17, #18. 5 of them happened in the evening or at a weekend (#2, #4, #9, #14, #17). Cost named: a ~1,500,000 ₸ roofing order (#13), ~15 dental leads on one Sunday (#14), 60 developer leads on a weekend (#2) | "Я плачу за клики весь вечер, а отвечать некому." (#4) |
| 2 | **The automation they already have answers wrongly or not at all.** | 7 of 18: button menu instead of an answer (#1), an invented price honoured at a loss (#5), "скоро ответим" and silence (#6), a bot on the wrong messenger (#7), Russian only when customers write in Kazakh (#11), a robot call taken for spam (#15), a double booking (#16). 16 of 18 are unhappy with their current tool | "Пишет красиво, но цены придумывает и не записывает на приём." (#5) |
| 3 | **The agency takes the blame.** The client sees unanswered leads as bad traffic and cuts the agency. | #1 "junk leads", #2 budget cut by half, #5 nearly dropped, #17 owner angry about "bad" traffic. #18 wants to resell the bot inside its own package | "Мы приводим заявку, а дальше она умирает в CRM." (#2) |

Pain 3 is why the agency, not the owner, is the buyer: the agency loses its client when the owner's team doesn't answer.

Also seen, but in fewer interviews: messages mixed in Kazakh and Russian that templates can't handle (#3, #11); two staff quoting different prices (#3); needing a live calendar or stock check (#10, #16).

## Assumptions checked

| Assumption (where it was written) | Result | Evidence |
|---|---|---|
| The primary user and buyer is the small-business owner (PRD 1.0.0, section 1) | **Not supported; replaced.** Untested for owners, since none were interviewed. Validated for agencies | 18 of 18 interviewees are agencies; #18 wants to resell it as its own service; the PRD now names the agency as buyer (1.1.0) |
| "Owners do not want to do this themselves" (`anti-wrapper.md`) | **Partly confirmed, through a different route.** Many owners have already handed messaging to an agency or its operators (#14, #18). Where volume is low, owners answer themselves and won't pay | #12: "мои клиенты не будут платить за это. У них 20 сообщений в день" |
| Owners will not let a bot talk without approving each reply (trust kill criterion) | **Not triggered as defined.** 10 of 18 need approval, but of the prices and wording, once (#1, #13), not of each reply | #1: "each salon signs off on prices and wording"; #13: the owner "wants to approve price ranges". Not asked about per-reply approval directly: confirm in the pilots |
| The product is free (PRD) | **Agencies expect to pay per client account.** 17 of 18 named a price; 4 signed an LOI. Nobody has paid | Stated: 7,000-80,000 ₸; backed by an LOI: 8,000-30,000 ₸ per client account (median 22,500 ₸); the 4 LOIs name 9-21 client accounts |
| A price of $10-30 a month is plausible (`competitive-teardown.md`) | **Consistent.** The backed prices are $16-60 at 500 ₸ per dollar | #4, #8, #13, #18 |
| Competition is Wazzup, Chatfuel, Umnico (`competitive-teardown.md`) | **Incomplete.** The interviews name the tools actually in use: button chatbot builders, Meta auto-replies, Bitrix24 Open Lines, ChatGPT through no-code automation, omnichannel contact centres, a voice robot, and **a local Kazakhstan AI sales bot** (#16) | The teardown's open item "local KZ players" is now confirmed as a real competitor |
| Any small business is a customer | **Not below ~30 messages a day.** The low-volume accounts won't pay | #9 (~30, no commitment), #12 (~25, no price), #17 (30 at weekends, pays only for sales periods) |

## Kill / pivot check

Against the criteria in [`competitive-teardown.md`](competitive-teardown.md), scored by `npm run cusdev:report`:

| Signal | Criterion | Result | Verdict |
|---|---|---|---|
| Pain | kill if fewer than 5 of 15 answer by hand more than 10 times a day | 18 | **pass** |
| Gap | kill if 5 or more use a tool that answers and books and are happy | 1 (#17, before telling the story) | **pass** |
| Willingness to pay | kill if fewer than 3 accept $10 a month or more with a deposit or signed LOI | 4 signed LOIs, 0 deposits | **pass, narrowly** |
| Trust | pivot to draft-and-approve if owners want to approve every reply | script flags 10 of 18; the interviews describe a one-time price sign-off | **not triggered**; the plan adds a one-time sign-off link instead |
| Margin | measured cost above 50 % of the price after the pilot | no pilot data | **not yet testable** |

## Spec changes

Already made in [`docs/specs/PRD.md`](../specs/PRD.md):

- **1.1.0:** the agency is the buyer; "agency mode lite" is planned; the list of what the gstack reviews cut.
- **1.1.1:** correction: no client has paid; the evidence is 4 signed LOIs.
- **1.2.0:** white-label widened to the bot-creation page, the dashboard and the widget, as the 4 agencies asked.

Still to decide, from this synthesis:

- **Minimum volume.** Target accounts with roughly 30 or more messages a day. Below that, nobody committed.
- **Kazakh understanding** stays a must-have, not a nice-to-have (#3, #11).
- **Calendar and stock integrations** stay out of scope for now. Only 2 interviews need them, and both price them as a condition.

## What would change this conclusion

- **The pilots show owners want to see replies before they are sent.** Then the trust gate is triggered after all and the pivot is draft-and-approve.
- **None of the 6 agencies (2 pilots, 4 LOIs) pays by 31 December 2026.** Then the willingness-to-pay evidence was only signatures. The kill line in [`office-hours.md`](office-hours.md) applies.
- **The LOIs name fewer accounts or lower prices than stated.** Checked on 15 December 2026: the team reported each LOI's terms, and they match the stated prices. Every LOI prices per client account per month (8,000, 25,000, 30,000 and 20,000 ₸) and together they name 9-21 client accounts. If every letter converted, that is 196,000-459,000 ₸ a month at the LOI prices, or 135,000-315,000 ₸ at the planned 15,000 ₸. Three of the 4 letters are at or above 15,000 ₸; #4 (8,000 ₸) is below it, and #18 holds only if the agency can resell under its own brand, which the white-label work covers. A letter is still not a payment.
