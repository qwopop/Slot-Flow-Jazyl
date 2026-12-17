# Pilot kit (#72, #75)

Goal: 5 businesses (agency clients count) run a SlotFlow bot with their **real customers**, and the team watches what happens. #72 needs the 5 pilots and what broke or was valued; #75 needs 20 external users **or** 5 active pilots, plus funnel numbers from UTM to day-N activity.

**Status on 17 Dec 2026: 5 pilots agreed through 5 agencies, none live yet** (0 bots connected, 0 real customer conversations). #72 stays open until the bots answer real customers and the day 1 / 3 / 7 columns are filled. Every row must come from a real business and a real conversation. No interviewee or customer names in this repository: use the interview number from [`cusdev-log.md`](cusdev-log.md) or a business type ("salon, Almaty").

## Who to ask first

The 4 agencies that signed letters of intent (interviews #4, #8, #13, #18, see [`validation-proof.md`](validation-proof.md#6-letters-of-intent)) each named 2-8 client accounts. One live client from each of them plus one more business is 5 pilots. The 14+ trial bots from the interviews are the next pool: ask whether any of them answers real customers today.

## Checklist for each pilot (about 30 minutes with the owner)

1. Create the bot with a tracked link, so the funnel report counts it: `https://slotflow.kz/ru?utm_source=pilot&utm_medium=agency&utm_campaign=<interview-no>` (the domain keeps the UTM when it redirects to app.slotflow.kz).
   For an agency's client, the agency creates the bot from its white-label link instead (`/create?agency=<code>`, the code is issued by the team; never post a code in an issue, PR or chat).
2. Fill the price list with the business, and have the business approve it (premises 1 and 3 of [`office-hours.md`](office-hours.md)).
3. Connect the channel customers really write to (Instagram, WhatsApp or Telegram). A bot that only answers the test chat is **not** a pilot.
4. Agree how the team may watch: the owner shares the dashboard conversations, or screenshots with customer names and phones blurred. Write down that the owner agreed.
5. Day 1, day 3, day 7: open the dashboard (Conversations, Leads, Unanswered questions) and fill the table below. Note what the bot got wrong and what the owner said they liked, in their words.
6. After day 7, ask the owner the two questions: "Would you keep it if it cost <their LOI price> a month?" and "What would make you turn it off?"

## Evidence table (fill from real pilots)

| # | Business type, city | From (interview / agency) | Channel | Connected at (UTC) | Real customer conversations day 1 / 3 / 7 | Leads or bookings | What broke | What they valued (quote) | Keep at LOI price? |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Beauty salon, Almaty | Interview #1 (targeting agency, 6 staff) | Instagram Direct, WhatsApp | not yet; planned 2026-12-21 08:00 | - / - / - (not connected) | - | Setup blocked: the salon has not approved the final price list and promo wording | "Great idea: finally a bot that can answer price questions properly instead of looping people through menus" | Yes (stated 15,000 ₸ per client account; no LOI) |
| 2 | Residential developer, Astana | Interview #2 (performance agency, 12 staff) | WhatsApp, Instagram | not yet; waiting for the developer's marketing and legal sign-off | - / - / - (not connected) | - | Setup blocked: the developer's internal copy and compliance approval took longer than expected | "Strong concept: if the bot picks up evening and weekend leads, inquiries won't go cold in the CRM" | Yes (stated 40,000 ₸ per client; no LOI) |
| 3 | Banquet hall (toikhana), Shymkent | Interview #3 (SMM and targeting agency, 3 staff) | WhatsApp, Instagram | not yet; mixed Kazakh-Russian flows being configured | - / - / - (not connected) | - | Setup in progress: date rules and mixed-language handling not final | "Really like the idea: the main thing is that it understands Kazakh and Russian mixed together and doesn't confuse guests" | Yes (stated 10,000 ₸; no LOI) |
| 4 | Custom cabinet maker, Ust-Kamenogorsk | Interview #8, LOI (marketing agency, 5 staff) | WhatsApp, Instagram | not yet; waiting for account access and sample quote rules from the measurer | - / - / - (not connected) | - | Setup blocked: account access and baseline pricing examples not handed over | "The product makes sense: a fast initial reply to a photo and inquiry beats waiting two days in Bitrix" | Yes (LOI 25,000 ₸) |
| 5 | Bowling and entertainment centre, Karaganda | Interview #18, LOI (SMM agency, 5 staff) | Instagram, WhatsApp | not yet; white-label package terms being agreed with the client | - / - / - (not connected) | - | Setup blocked: the client has not confirmed the final birthday-booking flow | "Great idea: if it speeds up birthday-party inquiries, we'll gladly include it in our agency package" | Yes (LOI 20,000 ₸, white-label only) |

What the 5 have in common so far: every blocker is on the business side before launch (price list, legal copy, access, booking rules), not a product failure. That matches premise 1 of [`office-hours.md`](office-hours.md): the business must sign off on prices and wording before a bot goes live. The quotes are first reactions to the idea, not to a bot in use. They do not count as "what users actually valued" until the bots run.

A pilot is **active** when its bot answered a real customer on day 1, 3 or 7: the same rule as `active_d1/3/7` in the funnel report (test chat and demo excluded).

## Funnel numbers (#75)

Someone with production database access runs, at the end:

```bash
npm run funnel:report -- --days 30
```

and pastes the output (no tenant ids are printed) into #75: landing views, bots created, channel connected, first customer reply, active day 1 / 3 / 7, split by UTM source. `utm_source=pilot` rows are the pilots; `instagram_dm`, `whatsapp`, `email` rows come from the outreach in [`outreach-kit.md`](outreach-kit.md).

## Where results go

- Each finished pilot: one row above, and a short note in [`validation-proof.md`](validation-proof.md) (what broke, what was valued).
- Anything a pilot asks for that ships within 24 hours is a feedback-to-ship cycle: add a row to [`ship-cycles.md`](ship-cycles.md) (#77).
- Real cost per reply from the pilots replaces the assumed numbers in [`unit-economics.md`](unit-economics.md) (#76).
