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
import { startDraining } from "@/server/lifecycle";
import { startLoadTestMode } from "@/server/load-test";
import { startTelemetry } from "@/server/otel";
import { markLoop, startHealthServer } from "./health";
import { beat, recoverStuckJobs, tick } from "./run";

let running = true;
// Load-test mode (#37) fakes external APIs before the loop starts; refuses to start on prod.
startLoadTestMode();
const telemetry = startTelemetry("slotflow-worker");

async function main() {
  log.info("worker started", { telegram: env.telegramMode });
  let lastBeat = 0;
  let lastMaintenance = 0;
  let lastPoll = 0;
  let lastEmailCheck = 0;
  let lastWaSync = 0;
  while (running) {
    markLoop();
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

const health = env.workerHealthPort > 0 ? startHealthServer(env.workerHealthPort, env.workerLivenessStaleMs) : null;

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    if (!running) return;
    log.info("worker stopping", { signal: sig });
    running = false;
    startDraining();
    // The current tick finishes first (jobs are not cut off mid-way); if it hangs, exit anyway before Kubernetes kills the pod.
    setTimeout(() => {
      log.warn("worker shutdown timed out, exiting");
      process.exit(1);
    }, env.shutdownTimeoutMs).unref();
  });
}

main().finally(async () => {
  health?.close();
  await telemetry?.shutdown();
  log.info("worker stopped");
});
