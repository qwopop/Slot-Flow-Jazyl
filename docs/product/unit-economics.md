# Unit economics

Issue label: `product` (#76). **This is still a model, not a measurement**: nobody pays yet, so there is no real cost or usage per account. Since 16 Dec it uses the **decided price** and the **volumes the 18 interviewed agencies stated**, instead of guesses, and it is per **client account**, the unit an agency resells (office hours, 15 Dec 2026). Model prices are the ones in `src/server/llm/models.ts`. Reproduce or change it: `npx tsx scripts/unit-economics.mts`.

## Inputs

| Input | Value | Kind | Where a measured number will come from |
|---|---|---|---|
| Price per client account a month | **15,000 ₸**; the 4 signed LOIs range 8,000–30,000 ₸ | decided (office hours, #74, #200) | first invoices |
| Customer messages a day per account | median **75**, range 25–400 (all 18 interviews) | stated, not measured (`cusdev-log.md`) | `messages` table after the pilot (#72) |
| Bot replies per customer message | 1 (messages close together are answered once, so the real number is lower) | assumed upper bound | `messages` table |
| Tokens per model call | 2,500 in, 150 out | assumed | `usage_counters.tokens_in/out` (recorded per day) |
| Model calls per reply | 1.3 (tool rounds) | assumed | `reply.ts` loop |
| Replies on the platform key | at most 200 a day per bot | decided in the product (`DAILY_AI_REPLY_QUOTA`) | n/a |
| Infra per account a month | $0.90 / $0.45 / $0.30 at 1K / 10K / 100K | assumed; the idle cluster alone is ~$105 a month, $0.105 per account at 1K (`docs/infra/finops.md`) | Azure Cost Management, cluster load tiers (#55) |
| Tenge per dollar | 500 | assumed; set it to the day's National Bank rate | n/a |

Not included: payment fees, support time, sales and marketing (see CAC below), WhatsApp/Meta conversation fees (billed to the business's own Meta account), and the free tier.

### LLM cost per client account per month

Messages a day (stated) x 1 reply x 1.3 model calls x 30 days, 2500 tokens in and 150 out per call. Replies above 200 a day are not answered on the platform key.

| Model | $ per call | low (25/day) | median (75/day) | high (400/day) |
|---|---|---|---|---|
| gpt-4.1-mini | 0.00124 | $1.21 | $3.63 | $9.67 |
| gemini-3.5-flash-lite | 0.00031 | $0.30 | $0.91 | $2.42 |
| gpt-5-nano | 0.00018 | $0.18 | $0.54 | $1.44 |
| openai/gpt-oss-120b | 0.00047 | $0.45 | $1.36 | $3.63 |

### Gross margin per client account (default model gpt-4.1-mini, median 75 messages a day)

Price in dollars at 500 tenge per dollar.

| Accounts | LLM | Infra | Cost per account | Margin at 8,000 ₸ (LOI low) | Margin at 15,000 ₸ (decided) | Margin at 30,000 ₸ (LOI high) |
|---|---|---|---|---|---|---|
| 1,000 | $3.63 | $0.90 | $4.53 | 72 % | 85 % | 92 % |
| 10,000 | $3.63 | $0.45 | $4.08 | 75 % | 86 % | 93 % |
| 100,000 | $3.63 | $0.30 | $3.93 | 75 % | 87 % | 93 % |

### CAC payback

No customer has been acquired yet, so CAC is unknown (the outreach experiment, #73, measures it). What the margin allows:

| Payback target | Highest CAC at 15,000 ₸, median account | at 15,000 ₸, busiest account (400/day) |
|---|---|---|
| 3 months | $76.42 (38,210 ₸) | $58.28 |
| 6 months | $152.84 (76,419 ₸) | $116.57 |
| 12 months | $305.68 (152,838 ₸) | $233.14 |

## What this says (and does not)

- **The price holds with room to spare.** At the decided 15,000 ₸, the median account (75 messages a day) leaves about **85 % gross margin** on the default model. Even the lowest LOI price (8,000 ₸) leaves over 70 %.
- **Volume is the risk, and the quota caps it.** The busiest interviewed account (400 messages a day) would cost about $9.70 a month, because the platform key answers at most 200 replies a day. That account would hit the cap by the afternoon, so it either brings its own API key or needs a higher-priced tier. That's a pricing decision to make once a real account gets there.
- **The model choice matters more than the infrastructure.** Switching the default to Flash-Lite or nano cuts the LLM cost by a factor of 4–7.
- **CAC is the missing number.** At 15,000 ₸, a 6-month payback allows up to about 76,000 ₸ (about $150) to acquire one client account. Selling through agencies should keep CAC well below that, because one agency brings several accounts (the 4 LOIs name 2–8 each), but that is a hypothesis until the outreach experiment (#73) and the pilots (#72) give a real CAC.
- **Next measurement:** after the first pilot week, compare each account's `cost_usd` per day in `usage_counters` and its message count with the median row above, and replace the stated and assumed inputs with measured ones.

  The query to run on production after the pilot week (prints no tenant names; paste the result into #76):

  ```sql
  SELECT count(DISTINCT project_id) AS accounts,
         round(avg(ai_replies), 1) AS replies_per_account_day,
         round(avg(cost_usd)::numeric, 4) AS ai_usd_per_account_day,
         round((sum(cost_usd) / nullif(sum(ai_replies), 0))::numeric, 5) AS ai_usd_per_reply
  FROM usage_counters
  WHERE day >= current_date - 7 AND ai_replies > 0;
  ```
