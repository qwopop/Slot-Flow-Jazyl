/**
 * Why does the bot not answer?  npm run ai:check
 * Calls every model the app would use right now with a one-word prompt and prints the provider's own answer or error.
 * Reads .env.local and .env like the app does; never prints an API key. Exit code 1 when no real model answers.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });
import { checkAi } from "../src/server/llm";

const r = await checkAi();
if (r.mode === "mock") {
  console.log(`Offline AI is in use: ${r.note}`);
  process.exit(0);
}
for (const x of r.results) console.log(`${x.ok ? "OK  " : "FAIL"} ${x.provider.padEnd(10)} ${x.model.padEnd(42)} ${String(x.ms).padStart(5)} ms  ${x.detail}`);
const good = r.results.filter((x) => x.ok).length;
console.log(`\n${good} of ${r.results.length} models answered.${good === 0 ? " The bot and the landing-page demo will fail until one works: fix the key or model named above." : ""}`);
process.exit(good === 0 ? 1 : 0);
