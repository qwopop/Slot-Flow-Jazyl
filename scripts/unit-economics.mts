/**
 * Prints the unit-economics tables of docs/product/unit-economics.md.
 * Model prices come from src/server/llm/models.ts (the same table the app uses for cost monitoring).
 * Every other input is labelled below as DECIDED, STATED (said in an interview, not measured) or ASSUMED.
 * Change one and rerun: npx tsx scripts/unit-economics.mts
 */
import { estimateCost } from "../src/server/llm/models";

// The unit is one client account: one business an agency resells a bot to (office hours, 15 Dec 2026).
const A = {
  // STATED: messages a day per account in the 18 interviews (docs/product/cusdev-log.md), median 75, range 25-400.
  messagesPerDay: { low: 25, median: 75, high: 400 } as Record<string, number>,
  // ASSUMED: the bot answers each customer message once at most (messages close together are answered together).
  repliesPerMessage: 1,
  // ASSUMED: tokens per model call, and the share of replies that call a tool (booking, lead) and need a second call.
  tokensInPerReply: 2500,
  tokensOutPerReply: 150,
  toolRoundsFactor: 1.3,
  // ASSUMED: hosting, database and backups per account, falling with scale. The idle cluster is ~$105 a month
  // (docs/infra/finops.md), i.e. $0.105 per account at 1K; 10K and 100K wait for the cluster load tiers (#55).
  infraUsdPerAccount: { 1_000: 0.9, 10_000: 0.45, 100_000: 0.3 } as Record<number, number>,
  // DECIDED: 15,000 tenge per client account a month (office hours); the 4 signed LOIs range 8,000-30,000 (#200).
  priceKzt: { "LOI low": 8_000, decided: 15_000, "LOI high": 30_000 } as Record<string, number>,
  // ASSUMED: tenge per US dollar. Set it to the National Bank rate of the day; the margins move little with it.
  kztPerUsd: 500,
  // DECIDED in the product: replies on the platform key are capped per bot per day (DAILY_AI_REPLY_QUOTA, default 200).
  dailyReplyQuota: 200,
};

const DAYS = 30;
const callUsd = (model: string) => estimateCost(model, A.tokensInPerReply, A.tokensOutPerReply);
const callsPerMonth = (perDay: number) => Math.min(perDay * A.repliesPerMessage, A.dailyReplyQuota) * DAYS * A.toolRoundsFactor;
const usd = (v: number) => `$${v.toFixed(2)}`;
const pct = (v: number) => `${(v * 100).toFixed(0)} %`;

console.log("### LLM cost per client account per month\n");
console.log(
  `Messages a day (stated) x ${A.repliesPerMessage} reply x ${A.toolRoundsFactor} model calls x ${DAYS} days, ${A.tokensInPerReply} tokens in and ${A.tokensOutPerReply} out per call. Replies above ${A.dailyReplyQuota} a day are not answered on the platform key.\n`,
);
const models = ["gpt-4.1-mini", "gemini-3.5-flash-lite", "gpt-5-nano", "openai/gpt-oss-120b"];
console.log(`| Model | $ per call | ${Object.entries(A.messagesPerDay).map(([k, v]) => `${k} (${v}/day)`).join(" | ")} |`);
console.log(`|---|---|${Object.keys(A.messagesPerDay).map(() => "---").join("|")}|`);
for (const m of models) {
  console.log(`| ${m} | ${callUsd(m).toFixed(5)} | ${Object.values(A.messagesPerDay).map((d) => usd(callUsd(m) * callsPerMonth(d))).join(" | ")} |`);
}

const llm = callUsd("gpt-4.1-mini") * callsPerMonth(A.messagesPerDay.median);
console.log(`\n### Gross margin per client account (default model gpt-4.1-mini, median ${A.messagesPerDay.median} messages a day)\n`);
console.log(`Price in dollars at ${A.kztPerUsd} tenge per dollar.\n`);
console.log(`| Accounts | LLM | Infra | Cost per account | ${Object.entries(A.priceKzt).map(([k, v]) => `Margin at ${v.toLocaleString("en-US")} ₸ (${k})`).join(" | ")} |`);
console.log(`|---|---|---|---|${Object.keys(A.priceKzt).map(() => "---").join("|")}|`);
for (const n of [1_000, 10_000, 100_000]) {
  const cost = llm + A.infraUsdPerAccount[n];
  const margins = Object.values(A.priceKzt).map((p) => pct((p / A.kztPerUsd - cost) / (p / A.kztPerUsd)));
  console.log(`| ${n.toLocaleString("en-US")} | ${usd(llm)} | ${usd(A.infraUsdPerAccount[n])} | ${usd(cost)} | ${margins.join(" | ")} |`);
}

const worst = callUsd("gpt-4.1-mini") * callsPerMonth(A.messagesPerDay.high) + A.infraUsdPerAccount[1_000];
const decided = A.priceKzt.decided / A.kztPerUsd;
console.log(`\n### CAC payback\n`);
console.log("No customer has been acquired yet, so CAC is unknown (the outreach experiment, #73, measures it). What the margin allows:\n");
console.log("| Payback target | Highest CAC at 15,000 ₸, median account | at 15,000 ₸, busiest account (400/day) |");
console.log("|---|---|---|");
for (const months of [3, 6, 12]) {
  const g = decided - (llm + A.infraUsdPerAccount[1_000]);
  console.log(`| ${months} months | ${usd(g * months)} (${Math.round(g * months * A.kztPerUsd).toLocaleString("en-US")} ₸) | ${usd((decided - worst) * months)} |`);
}
