/**
 * Background worker: message replies (debounced + paced), follow-ups, document indexing,
 * notification retries, webhooks and daily maintenance. Run with `npm run worker`.
 */
import { config } from "dotenv";
// Same precedence as Next.js: .env.local wins over .env (dotenv never overrides values that are already set).
config({ path: ".env.local", quiet: true });
config({ quiet: true });
import { closeSql } from "@/server/db";
import { log, reportError } from "@/server/logger";
import { pollEmailOnce } from "@/server/channels/email";
import { stopAllWhatsappQrSessions, syncWhatsappQrSessions } from "@/server/channels/whatsapp-qr";
import { pollTelegramOnce } from "@/server/channels/telegram-service";
import { env } from "@/server/env";
import { pollNotifyBotOnce } from "@/server/notify-bot";
import { enqueue } from "@/server/queue";
import { beat, recoverStuckJobs, tick } from "./run";

let running = true;

async function main() {
  log.info("worker started", { telegram: env.telegramMode });
  let lastBeat = 0;
  let lastMaintenance = 0;
  let lastPoll = 0;
  let lastEmailCheck = 0;
  let lastWaSync = 0;
  while (running) {
    try {
      const now = Date.now();
      if (now - lastBeat > 10_000) {
        await beat();
        await recoverStuckJobs();
        lastBeat = now;
      }
      if (now - lastMaintenance > 6 * 60 * 60 * 1000) {
        await enqueue("maintenance.inactive", {}, { idempotencyKey: "maintenance.inactive" });
        lastMaintenance = now;
      }
      let polled = 0;
      if (env.telegramMode === "polling" && now - lastPoll > 1500) {
        lastPoll = now;
        polled = await pollTelegramOnce();
        polled += await pollNotifyBotOnce();
      }
      // Mailboxes decide themselves when they are due (EMAIL_POLL_SECONDS); this only looks every few seconds.
      if (now - lastEmailCheck > 5000) {
        lastEmailCheck = now;
        polled += await pollEmailOnce();
      }
      // Linked WhatsApp (QR) devices: the sockets live here in the worker.
      if (now - lastWaSync > 3000) {
        lastWaSync = now;
        await syncWhatsappQrSessions();
      }
      const n = (await tick()) + polled;
      if (n === 0) await new Promise((r) => setTimeout(r, 1000));
    } catch (e) {
      await reportError(e, { where: "worker.loop" });
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  await stopAllWhatsappQrSessions();
  await closeSql();
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    log.info("worker stopping");
    running = false;
  });
}

main();
