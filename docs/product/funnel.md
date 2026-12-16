# Acquisition funnel and pricing intent

Issues #38, #39, #40. Label `product`, `feature`. No third-party analytics SDK: events go to our own Postgres, and nothing in them identifies a customer.

## Funnel (UTM -> landing -> signup -> aha -> day-7 retention)

| Step | Event | Recorded by | Counted as |
|---|---|---|---|
| Landing | `landing_view` | browser beacon `POST /api/events`, once per browser session | distinct browsers |
| Signup | `bot_created` | `createProjectFromRequest`, with the UTM parameters of the sign-up form | bots |
| Channel connected | `channel_connected` | database trigger on `channels` (any real channel, not the test chat or the demo) | bots |
| Aha: first real customer reply | `first_customer_reply` | reply pipeline, only on a real channel (the website widget counts) | bots |
| Retention | `active_d1`, `active_d3`, `active_d7` | the daily maintenance job | bots |

`active_dN` means the bot received a real customer message during the 24 hours that start N days after it was created. It is written once that window is over.

UTM parameters (`utm_source`, `utm_medium`, `utm_campaign`) are read from the landing URL, kept in the browser's local storage together with a random visitor id (no cookies), and sent with the sign-up. Every later step of a bot is attributed to the source of its `bot_created` event, so the report can show conversion per source.

Privacy: `funnel_events` holds a random browser id, a project id, the plan and three UTM strings. No IP address, no customer message, no contact. There is no foreign key to `projects`, so deleting an inactive bot keeps the history.

## Report

```bash
npm run funnel:report -- --days 30          # text
npm run funnel:report -- --json             # the same data as JSON
```

It prints conversion per step (of the previous step and of landing), a table per UTM source (landing views, bots created, landing to bot), and pricing intent per plan and source (clicks, distinct visitors, pilot requests). Run it against the production database with its `DATABASE_URL`.

## Fake-door pricing (#38)

Free, Pro (9 900 ₸ per month), Business (24 900 ₸ per month), and since 16 Dec an **Agency** row at 15,000 ₸ per client account a month (#237). Pro and Business are test values. The agency price is the one decided after the interviews (#74, `validation-proof.md`), and the fake door now measures intent for it beside the others. A click on a paid plan stores `pricing_click` with the plan and the UTM source and opens a form; the form stores the plan, the contact the visitor typed and the UTM source in `pilot_requests`. No payment is taken. Limits: 60 events a minute and 5 pilot requests an hour per IP.

## Growth loop (#40)

The website chat shows "Made with SlotFlow" (en, kk, ru). It links to `/<locale>?utm_source=widget&utm_medium=referral&utm_campaign=<widget key>`. The click is a normal `landing_view` with source `widget`, so the report shows widget clicks, and the bots created from them, as the `widget` row. Referral rewards are out of scope.
