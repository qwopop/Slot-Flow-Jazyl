/**
 * Prints the unit-economics tables of docs/product/unit-economics.md.
 * Model prices come from src/server/llm/models.ts (the same table the app uses for cost monitoring).
 * Everything else is an ASSUMPTION written out below; change it and rerun: npx tsx scripts/unit-economics.mts
 */
import { estimateCost } from "../src/server/llm/models";

// Assumptions (not measurements): a small business with a busy messenger inbox.
const A = {
  conversationsPerActiveUserPerMonth: 300, // chats a business receives and the bot handles
  repliesPerConversation: 4,
  tokensInPerReply: 2500, // system prompt + business data + retrieved knowledge + chat history
  tokensOutPerReply: 150,
  toolRoundsFactor: 1.3, // some replies call a tool (booking, lead) and need a second model call
  infraUsdPerUserPerMonth: { 1_000: 0.9, 10_000: 0.45, 100_000: 0.3 } as Record<number, number>, // hosting, db, backups: guesses that fall with scale
  arpuUsd: [10, 20, 30],
};

const callsPerUser = A.conversationsPerActiveUserPerMonth * A.repliesPerConversation * A.toolRoundsFactor;
const models = ["gpt-4.1-mini", "gemini-3.5-flash-lite", "gpt-5-nano", "openai/gpt-oss-120b"];

console.log("### LLM cost per active user per month\n");
console.log(
  `${A.conversationsPerActiveUserPerMonth} conversations x ${A.repliesPerConversation} replies x ${A.toolRoundsFactor} = ${callsPerUser.toFixed(0)} model calls, ${A.tokensInPerReply} tokens in and ${A.tokensOutPerReply} out each.\n`,
);
console.log("| Model | $ per model call | $ per active user / month |");
console.log("|---|---|---|");
for (const m of models) {
  const per = estimateCost(m, A.tokensInPerReply, A.tokensOutPerReply);
  console.log(`| ${m} | ${per.toFixed(5)} | ${(per * callsPerUser).toFixed(2)} |`);
}

console.log("\n### Total cost and margin at scale (default model gpt-4.1-mini)\n");
console.log("| Active users | LLM $/month | Infra $/month | Total $/month | Cost per user | Margin at $10 | at $20 | at $30 |");
console.log("|---|---|---|---|---|---|---|---|");
const llmPerUser = estimateCost("gpt-4.1-mini", A.tokensInPerReply, A.tokensOutPerReply) * callsPerUser;
for (const n of [1_000, 10_000, 100_000]) {
  const infra = A.infraUsdPerUserPerMonth[n] * n;
  const total = llmPerUser * n + infra;
  const per = total / n;
  const margins = A.arpuUsd.map((a) => `${(((a - per) / a) * 100).toFixed(0)} %`);
  console.log(`| ${n.toLocaleString("en-US")} | ${(llmPerUser * n).toFixed(0)} | ${infra.toFixed(0)} | ${total.toFixed(0)} | $${per.toFixed(2)} | ${margins.join(" | ")} |`);
}
