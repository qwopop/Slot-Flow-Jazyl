# Office hours: SlotFlow (gstack `/office-hours`, Startup mode)

Session run on 15 December 2026 with the team, following garrytan/gstack `office-hours` (Startup mode: reality check, forcing questions one at a time, premises, approaches, design doc). Evidence comes from the 18 stranger interviews in [`cusdev-log.md`](cusdev-log.md) (#70) and the team's own answers, quoted below. Refs #67.

Status: **APPROVED** (approach A, chosen by the team).

## What changed in our framing

| Before office hours | After |
|---|---|
| Buyer: the small-business owner (PRD section 1) | Buyer: the agency or ad freelancer, per client account; the owner approves prices |
| Pitch: a free AI assistant for any business | An after-hours lead answerer for agencies' ad clients |
| Pricing: fake-door Pro 9,900 ₸ and Business 24,900 ₸ | About 15,000 ₸ per client account: the median *stated* price. The 4 prices backed by a signed LOI range from 8,000 to 30,000 ₸ per client account (median 22,500 ₸), and the letters name 9-21 client accounts: 135,000-315,000 ₸ a month at 15,000 ₸ if all convert |
| "Many people created bots" counted as demand | Only the 4 signed LOIs count as demand; nobody has paid yet; bot creation is activation |
| Approval treated as a reason to pivot to draft-and-approve | A one-time price sign-off per client |

## Problem statement

Marketing agencies and ad freelancers in Kazakhstan run Instagram and WhatsApp ads for small businesses and are paid for leads. The leads arrive as messages, most of them in the evening and at weekends, mixed Russian and Kazakh, asking about prices. Nobody answers them fast enough, the lead goes cold, and the business owner blames the agency for "junk leads". The tools they use today either show a button menu, only understand Russian, or invent prices.

## Demand evidence

From the 18 interviews (all strangers, 10-15 December 2026):

| Signal | Count | Where |
|---|---|---|
| Answer messages by hand, at least in part | 18 of 18 | every interview |
| Unhappy with the tool they use now | 16 of 18 | #17 said "everything is fine" until telling the story; #18 uses no tool |
| Lost a customer to a slow or missing answer | 10 of 18 | #1, #2, #4, #6, #8, #9, #13, #14, #17, #18; in the evening or at a weekend: 5 (#2, #4, #9, #14, #17) |
| Existing automation answered wrongly or not at all | 7 of 18 | #1 menu, #5 invented price, #6 "скоро ответим", #7 wrong messenger, #11 Russian only, #15 robot call, #16 double booking |
| Needs a live calendar or stock check | 2 of 18 | #10 pharmacies, #16 double booking |
| **Paid** for a pilot month | **0** | #5 and #14 were first logged as paid; the team corrected this on 15 December: they agreed to a pilot but have not paid |
| Signed a letter of intent | 4 | #4, #8, #13, #18 |
| Time (pilot or weekly call) / intro / nothing | 9 / 3 / 2 | the 9 include #5 and #14 |

`npm run cusdev:report` on that log: Pain OK (18), Gap OK (1 happy tool user), Willingness to pay OK (4 signed LOIs at $10 or more, just above the gate of 3), **Trust flagged** (10 of 18 want approval). See "Premises" for how the trust flag is read.

After the interviews the team offered a free trial. Team's answer: "we simply offered the chance to try the product for free and create one's own assistants, following an initial test interview", and "14+ interviewed and built a bot". That is **activation, founder-reported**: the bots exist, but how many answer real customers is not measured yet. The team's answer on 15 December: "when they tested it they told me like yes everything is working", which is testers' feedback, not a count of live bots.

## Status quo

Every interviewee already pays for something, mostly people: 150,000-450,000 ₸ a month on staff or operators who answer DMs, plus a tool (button builders, Meta auto-replies, Bitrix24 Open Lines, a custom Telegram bot, an omnichannel platform, remote operators). The real competitor is a junior manager answering Instagram until 22:00, then nobody.

## Target user and narrowest wedge

- **Buyer:** the agency or ad freelancer, paying per client account. The business owner approves prices and wording once.
- **Wedge (team's choice: "Agency: after-hours bot"):** one bot per client account that answers Instagram and WhatsApp leads in Russian and Kazakh in the evenings and at weekends, quotes only prices the business approved, and captures the lead or booking. About **15,000 ₸ per client account per month**. That is the median price interviewees *stated*, which the Mom Test treats as a guess. The 6 prices backed by money or a signed LOI run from 8,000 to 50,000 ₸ (median 22,500 ₸), so 15,000 ₸ is a cautious starting price for the pilots to confirm, not a measured one.
- **Not the wedge:** selling to business owners directly (the current PRD; no interview supports it yet) and calendar or stock integrations (3 interviews, per-client integration work).

## Observation

Team's answer to "what surprised you?": "an agency built 3 bots, one per client, and asked how to hide our logo", then "yes it really happened but it was not one agency it was 4". Founder-reported, not logged in product data. It matches interview #18: 20,000 ₸ per client "as long as the agency can resell it under its own service", and "Если бот поможет — мы его включим в наш пакет": agencies want to resell this as their own service.

## Constraints

- Course deadline 17 December 2026, 23:59: whatever ships must ship in about 2 days.
- No accounts (ADR 0002): each bot has a private admin link, and "My bots" lives in the browser.
- Three languages for every string (en, kk, ru); no invented prices.

## Premises (team: "All five hold")

1. The buyer is the agency or freelancer; the business owner approves prices and wording (10 of 18).
2. They pay for fast answers to ad leads, above all after hours (10 of 18 lost a customer to a slow answer; 5 of those in the evening or at a weekend). Accounts under about 30 messages a day will not pay (#9, #12, #17).
3. The bot must never invent a price and must understand Kazakh and Russian; being correct beats being clever.
4. The code already covers most of it (channels, KZ and RU, price list, bookings). Missing for agencies: one place for all client bots, hidden SlotFlow branding, business sign-off on prices and wording, per-client billing at about 15,000 ₸.
5. The 4 signed LOIs are the only demand evidence; nobody has paid yet. Building a bot in a free trial is only activation.

**On the trust flag.** The report's gate assumes "approval" means approving every reply, and it says pivot to draft-and-approve. In the interviews approval means signing off on the price list and wording once per client (#1: "each salon signs off on prices and wording"; #13: the store owner "wants to approve price ranges"). So the answer is a one-time sign-off link, not a human approving every message. This is the main judgement call in this document; revisit it if pilots show owners asking to see replies before they are sent.

## Approaches considered

| | Approach | Effort | Risk | Verdict |
|---|---|---|---|---|
| **A** | **Agency mode lite:** per-bot option to hide SlotFlow branding; read-only link for the business owner to approve prices and wording; agency pricing section at 15,000 ₸ per account; "My bots" as the client list | S | Low | **Chosen** |
| B | Agency workspace: an agency account holding all client bots, own domain, client approval portal, per-client billing (Kaspi) | XL | High | Rejected: breaks ADR 0002 and cannot ship by 17 December |
| C | Done-for-you pilots: the team sets up bots by hand for the 2 agreed pilots and 4 LOIs | S | Low | Kept as the assignment below, but ships no product change |

## Recommended approach

A. It answers the request 4 agencies made unprompted (hide the logo), it closes the sign-off gap behind the trust flag, and it fits in one feedback-to-ship cycle under 24 hours. The plan goes to the CEO, design and engineering reviews next (#68).

## Open questions

- How many of the 14+ trial bots answer real customers today? Needs a count from the database, not memory.
- Does an agency need one link per client, or one list of all clients? "My bots" works on one browser only.
- Who pays: the agency on behalf of the client, or the client directly? Every interview assumed the agency.

## Success criteria

- The 2 pilot agencies (#5, #14) each have one client account answering after-hours leads.
- After-hours leads answered, counted from conversations, with **0 invented prices**.
- The first paid month: at least one pilot or LOI agency pays 15,000 ₸ or more.

## Dependencies

Live dev environment (Azure, #182), the price-list feature, Instagram and WhatsApp channels, the cusdev log (#70) and its synthesis (#71).

## The assignment

**By Friday 18 December 2026, put one client account live for each of the 2 agencies that agreed to a pilot (Atyrau clinics, Semey dental), and by 25 December count after-hours leads answered. Target: 20 or more, with 0 invented prices. Then ask all 6 (the 2 pilots and the 4 LOI agencies) for the first paid month.** Until someone pays, the demand evidence is 4 signatures.

## Kill or success line

**Success** if by 31 December 2026 at least 3 agencies pay for at least 1 client account each. **Kill this wedge** (back to owner-direct or booking accuracy) if by then fewer than 2 agencies have paid at all.

## What I noticed about how you think

- You first answered the reality check with "Some built a bot", then "14+". When pushed for an exact number, you produced the file. The file is much stronger than the summary was: lead with the evidence, not the adjective.
- You picked the narrow wedge without arguing for the broader market, which is right for a team with 2 days.
- You corrected my example to "it was 4" rather than accepting it. Keep doing that: only facts that happened go in this repo.
