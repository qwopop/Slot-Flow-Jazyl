# Competitive teardown and kill gate

Facts below come from a web search on 2026-12-10 (links at the bottom). Search snippets, not the vendors' live pages, so **re-check each price on the vendor's page before quoting it in the defense**. Where the sources disagreed or showed nothing, it says so. Nothing here is from a customer interview yet.

## Three real competitors

| | Wazzup | Chatfuel | Umnico |
|---|---|---|---|
| What it is | Connects WhatsApp, Telegram, Instagram, Viber to a CRM; a team inbox | Chatbot builder for Instagram, WhatsApp, Messenger with AI replies | Multi-channel inbox for messengers, charged per connected channel |
| Pricing (as found) | Per channel per month: Start $15 (50 dialogues), Inbox $30, Pro $45, Max $90 (unlimited); Telegram bot: free tier, Max $45; Instagram: Inbox $30, Max $45. Older listings show per-user prices, so figures conflict | Business $20/month ($18 billed yearly) plus a prepaid wallet; AI billed per token ($2.75 / 1M in, $16.50 / 1M out); WhatsApp at Meta's rate +10%. One analysis estimates $46-76/month AI usage for 1,000 WhatsApp chats | À la carte per integration (Telegram bot about $6.50, Viber bot $13 per month in one guide), extra operator seats; discounts up to 50% for long terms. No separate price found for an AI bot |
| Onboarding friction | Connect channels and a CRM; 3-day trial reported | 7-day trial reported; the owner builds flows and sets up the AI | Per-channel setup; reviews call the AI bot early-stage and slow to set up |
| Retention hooks | CRM integrations, per-channel subscriptions | Wallet and flows built by the owner (switching cost) | Inbox the team lives in |
| Unit economics visible to us | Revenue is per channel, so cost grows with channels, not with AI usage (AI is not their core) | AI cost passed to the customer at a markup, so they carry no margin risk but the customer sees usage bills | Per-integration revenue; AI is a rule-based flow builder per one review |
| Where SlotFlow is different | Wazzup is mainly a connector/inbox; the bot that answers and books is not the product | The owner must design the bot; SlotFlow generates it from a business description and knowledge upload | Inbox first; SlotFlow answers by itself and books in a calendar |

## What this tells us (and what it does not)

- The pieces exist separately (inbox, flow builder, CRM connector). The gap we bet on is **an AI that is configured by describing the business, answers in Kazakh/Russian/English, and books and syncs to the CRM, all in one**. We have not verified that no competitor offers this; we only looked at three.
- Price anchors: channel inboxes cost $6-$90 per channel per month; a builder is about $20 plus usage. Our modeled cost is about $2-3 per active business per month (`unit-economics.md`, assumptions unverified), so a price in the $10-30 range is plausible against these anchors. Pricing is **not decided**.
- Not researched: Kazakhstan-local players and Meta's own built-in business AI. Those are the likeliest real threats and must be added before the defense.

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

- Wazzup price plans: https://wazzup24.com/help/payment-en/price-plans-en/ , overview: https://wazzup24.com/
- Chatfuel plans and pricing: https://chatfuel.com/docs/billing/chatfuel-plans-and-pricing , SDK pricing: https://sdk.chatfuel.com/pricing
- Umnico payment page: https://umnico.com/en/payment , third-party guide: https://www.eesel.ai/blog/umnico-pricing
