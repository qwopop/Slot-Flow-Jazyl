# Competitive teardown and kill gate

Facts below first came from a web search on 2026-12-10. On **2026-12-15** the vendor pages were read again (#69): what was confirmed, changed or could not be read is marked in each cell. Where the sources disagreed or showed nothing, it says so.

## Three real competitors

| | Wazzup | Chatfuel | Umnico |
|---|---|---|---|
| What it is | Connects WhatsApp, Telegram, Instagram, Viber to a CRM; a team inbox | Chatbot builder for Instagram, WhatsApp, Messenger with AI replies | Multi-channel inbox for messengers, charged per connected channel |
| Pricing | Per channel per month: Start $15 (50 dialogues), Inbox $30, Pro $45, Max $90 (unlimited); Telegram bot: free tier, Max $45; Instagram: Inbox $30, Max $45. **Not re-checked on 15 Dec: the vendor page refused the request (403)** | **Re-checked 15 Dec on chatfuel.com/pricing:** Business S US$18/month billed yearly (US$216/year) with US$20 AI credits a month; **Agency S US$90/month billed yearly (US$1,080/year) for 3 companies**, US$100 AI credits, an agency management dashboard and bulk pricing. Usage beyond credits comes from a prepaid wallet | À la carte per integration (Telegram bot about $6.50, Viber bot $13 per month in one guide), extra operator seats. **Re-checked 15 Dec:** the payment page confirms daily write-off per tariff and up to 50% off for periods longer than a month; the prices themselves load in the browser and were not readable |
| Onboarding friction | Connect channels and a CRM; 3-day trial reported | 7-day trial reported; the owner builds flows and sets up the AI | Per-channel setup; reviews call the AI bot early-stage and slow to set up |
| Retention hooks | CRM integrations, per-channel subscriptions | Wallet and flows built by the owner (switching cost) | Inbox the team lives in |
| Unit economics visible to us | Revenue is per channel, so cost grows with channels, not with AI usage (AI is not their core) | AI cost passed to the customer at a markup, so they carry no margin risk but the customer sees usage bills | Per-integration revenue; AI is a rule-based flow builder per one review |
| Where SlotFlow is different | Wazzup is mainly a connector/inbox; the bot that answers and books is not the product | The owner must design the bot; SlotFlow generates it from a business description and knowledge upload | Inbox first; SlotFlow answers by itself and books in a calendar |

## What this tells us (and what it does not)

- The pieces exist separately (inbox, flow builder, CRM connector). The gap we bet on is **an AI that is configured by describing the business, answers in Kazakh/Russian/English, and books and syncs to the CRM, all in one**. We have not verified that no competitor offers this; we only looked at three.
- Price anchors: channel inboxes cost $6-$90 per channel per month; a builder is about $20 plus usage. Our modeled cost is about $4.50 per client account a month at the median stated volume (`unit-economics.md`, a model and not a measurement). The price was decided on 15 Dec at 15,000 ₸ per client account (about $30), in line with these anchors and with Chatfuel's Agency S ($90 for 3 companies).
- **Chatfuel already sells to agencies** (Agency S, 3 client companies for US$90 a month, about US$30 per company). That is our wedge's closest priced competitor: our answer is Kazakh and Russian answers grounded in the business's own approved prices, booking, and white-label for the agency (`office-hours.md`).
- Meta's own built-in business AI is still not researched.

## Kazakhstan players (#69)

| | YCLIENTS / Altegio | Dikidi | Local AI sales bot |
|---|---|---|---|
| What it is | Online booking and CRM for salons and clinics; YCLIENTS in Russia and Kazakhstan, Altegio its international brand. **Read 15 Dec on alteg.io/en/pricing:** WhatsApp, SMS, email and push reminders, an integrations hub with messengers, and "Connect Claude, ChatGPT or your own agent – it books, reschedules and reports" | Online booking for beauty and service businesses, listed in the issue as a Kazakhstan player; its home page was read on 15 Dec but its feature list was not checked | Named by an interviewee as the tool in use (interview #16 in `cusdev-log.md`); product name not recorded |
| Pricing | **Kazakhstan, read by the team from Kazakhstan on 16 Dec:** YCLIENTS up to 3 staff from about **3,755–6,570 ₸ a month**, up to 10 staff about **12,520–21,910 ₸ a month**, billed in roubles (so the tenge figure moves with the exchange rate). The range depends on the billing term. From outside Kazakhstan the Altegio page shows Hungarian forints instead (4,280–7,490 Ft a month, read 15 Dec) | **Read by the team from Kazakhstan on 16 Dec:** Base plan free (0 ₸); paid LITE, PRO and VIP plans show their tenge price only inside the app, so not recorded here | Unknown |
| Threat to SlotFlow | High for booking: they own the calendar and now let an outside AI agent book in it. They do not answer customers by themselves | Booking only, no AI answers found | Direct: same promise in the same market |
| Where SlotFlow is different | Answers and sells in the chat before the booking; could plug into their calendar rather than replace it | Same | Unknown until the team names it; ask interviewee #16 |

**What the prices mean for SlotFlow:** a small salon pays YCLIENTS about 3,755–6,570 ₸ a month for booking and Dikidi's base plan costs nothing. The agency plan's 15,000 ₸ per client account sits above a small business's booking tool, so it has to be sold on the leads it answers after hours, not as booking software (`unit-economics.md`).

**Still to do:** the name of the local AI sales bot (the team is asking interviewee #16), and Dikidi's paid-plan prices if someone opens them in the app.

## Kill / pivot criteria (set before the interviews)

| Signal | Kill or pivot if | Then |
|---|---|---|
| Pain | Fewer than 5 of 15 interviewed owners answer customers by hand in messengers more than 10 times a day | The problem is too small: pivot to the segment where they do (clinics, salons, delivery) or stop |
| Gap | 5 or more already use a tool that answers and books for them and are not unhappy | No gap: pivot to the unserved language/vertical, or to being a plug-in for an incumbent |
| Willingness to pay | Fewer than 3 owners accept a price of $10/month or more, with a real commitment (card, deposit or signed LOI) | Re-price or change the model (per booking, not per month) |
| Margin | Measured cost per active business exceeds 50% of the price after the pilot | Switch default model, cap usage, or raise the price |
| Trust | Owners will not let a bot talk to customers without approving each reply | Pivot to a draft-and-approve assistant |

If CusDev invalidates the idea, the pivot and the reason go into `cusdev-synthesis.md`, and the changed spec into `docs/specs/PRD.md`.

## Sources

- TrustMRR, ConvertLabs (reference product, read 2026-12-15): https://trustmrr.com/startup/convertlabs
  - Screenshots taken by a team member on 2026-12-16 at about 06:13 UTC (12:13 on the screenshot's clock). The page then showed MRR **$27,586**, 463 active subscriptions, **$34,206** revenue in the last 30 days (up 21 % on the previous period) and **$2,296,402** all-time (ranked #61 on TrustMRR), founded April 2018 in the United States. Its insights: B2B, about 1,000 users, home-service business owners, plans $67, $197 and $397 a month, Stripe in the stack. The PRD's figures are from the day before (`docs/specs/PRD.md`, #69).
    - [Revenue and MRR](img/trustmrr-convertlabs-2026-12-16-metrics.png)
    - [Insights: audience, market, pricing](img/trustmrr-convertlabs-2026-12-16-insights.png)
    - [The product's own site](img/trustmrr-convertlabs-2026-12-16-site.png)
- Chatfuel pricing (read 2026-12-15): https://chatfuel.com/pricing
- Altegio pricing (read 2026-12-15): https://alteg.io/en/pricing ; Dikidi: https://dikidi.net/
- YCLIENTS and Dikidi Kazakhstan prices: read by a team member in Kazakhstan on 2026-12-16 from yclients.kz and dikidi.net

- Wazzup price plans: https://wazzup24.com/help/payment-en/price-plans-en/ , overview: https://wazzup24.com/
- Chatfuel plans and pricing: https://chatfuel.com/docs/billing/chatfuel-plans-and-pricing , SDK pricing: https://sdk.chatfuel.com/pricing
- Umnico payment page: https://umnico.com/en/payment , third-party guide: https://www.eesel.ai/blog/umnico-pricing
