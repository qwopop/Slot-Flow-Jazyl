# Unit economics

Issue label: `product`. **This is a model, not a measurement.** Model prices are the ones in `src/server/llm/models.ts`; every other number is an assumption listed below and is not backed by real usage yet (the product has no paying users). Reproduce or change it: `npx tsx scripts/unit-economics.mts`.

## Assumptions (all unverified)

| Assumption | Value | Where a real number will come from |
|---|---|---|
| Conversations handled per active business per month | 300 | usage_counters + conversations table after the pilot |
| Bot replies per conversation | 4 | `messages` table |
| Tokens per model call | 2,500 in, 150 out | `usage_counters.tokens_in/out` (the app already records them per day) |
| Model calls per reply | 1.3 (tool rounds) | `reply.ts` loop |
| Infra per user per month | $0.90 / $0.45 / $0.30 at 1K / 10K / 100K | cloud bill once deployed |
| Price per month (ARPU) | $10 / $20 / $30, **not decided** | pricing interviews (`cusdev-log.md`) |

Not included: payment fees, support time, sales and marketing, WhatsApp/Meta conversation fees (billed to the customer's own Meta account), the free daily quota given to new users.

### LLM cost per active user per month

300 conversations x 4 replies x 1.3 = 1560 model calls, 2500 tokens in and 150 out each.

| Model | $ per model call | $ per active user / month |
|---|---|---|
| gpt-4.1-mini | 0.00124 | 1.93 |
| gemini-3.5-flash-lite | 0.00031 | 0.48 |
| gpt-5-nano | 0.00018 | 0.29 |
| openai/gpt-oss-120b | 0.00047 | 0.73 |

### Total cost and margin at scale (default model gpt-4.1-mini)

| Active users | LLM $/month | Infra $/month | Total $/month | Cost per user | Margin at $10 | at $20 | at $30 |
|---|---|---|---|---|---|---|---|
| 1,000 | 1934 | 900 | 2834 | $2.83 | 72 % | 86 % | 91 % |
| 10,000 | 19344 | 4500 | 23844 | $2.38 | 76 % | 88 % | 92 % |
| 100,000 | 193440 | 30000 | 223440 | $2.23 | 78 % | 89 % | 93 % |


## What this says (and does not)

- At the default model the LLM is the main cost, roughly $1.9 per active user per month; switching the default to Flash-Lite or nano cuts that to $0.3-0.5. The existing model fallback chain and the `FREE_TIER_MODELS` rule already push cost down; the free OpenRouter models cost $0 but are rate-limited.
- Under these assumptions gross margin stays above 70 % at a $10 price. It would turn negative only if a user's volume were about 4-5x the assumption on the default model (about 1,400 conversations a month at $10), which is why the platform key is capped by a per-project daily quota (`DAILY_AI_REPLY_QUOTA`, default 200 replies a day; businesses that bring their own API key are not capped and pay their own model bill).
- The real test is the first 10 pilot businesses: compare their `cost_usd` per day in `usage_counters` with this table and replace each assumption with the measured value.
