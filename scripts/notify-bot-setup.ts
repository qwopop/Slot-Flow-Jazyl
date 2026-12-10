import "dotenv/config";
import { env } from "@/server/env";
import { getMe, setWebhook } from "@/server/channels/telegram";

/** Register the platform notification bot's webhook: npm run notify:setup */
async function main() {
  if (!env.notifyBotToken || !env.notifyBotWebhookSecret) throw new Error("Set NOTIFY_BOT_TOKEN and NOTIFY_BOT_WEBHOOK_SECRET first.");
  if (!env.appUrl.startsWith("https://")) throw new Error("APP_URL must be a public https:// URL for Telegram webhooks.");
  const me = await getMe(env.notifyBotToken);
  await setWebhook(env.notifyBotToken, `${env.appUrl}/api/notify-bot`, env.notifyBotWebhookSecret);
  console.log(`Webhook set for @${me.username} -> ${env.appUrl}/api/notify-bot`);
  if (env.notifyBotUsername && env.notifyBotUsername !== me.username) console.warn(`NOTIFY_BOT_USERNAME (${env.notifyBotUsername}) differs from the bot's username (${me.username}).`);
}

main().catch((e) => {
  console.error(e.message || e);
  process.exitCode = 1;
});
