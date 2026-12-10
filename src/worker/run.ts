import { sql } from "@/server/db";
import { processDueFollowups } from "@/server/engine/followups";
import { housekeeping, processInactiveProjects } from "@/server/engine/maintenance";
import { deliverNotification, deliverWebhook } from "@/server/engine/notify";
import { processReplyJob } from "@/server/engine/reply";
import { sendQueuedWaMessage } from "@/server/channels/whatsapp-qr";
import { syncLeadToBitrix } from "@/server/integrations/bitrix24";
import { syncLeadToAmo } from "@/server/integrations/amocrm";
import { syncLeadToSheet } from "@/server/integrations/google-sheets";
import { indexDocument } from "@/server/knowledge";
import { reportError } from "@/server/logger";
import { claimJobs, completeJob, failJob, recoverStuckJobs, type Job } from "@/server/queue";

export async function handleJob(job: Job) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const p = job.payload as any;
  switch (job.type) {
    case "reply":
      await processReplyJob(p);
      return;
    case "index_document":
      await indexDocument(p.documentId);
      return;
    case "notify":
      await deliverNotification(p.notificationId);
      return;
    case "webhook.deliver":
      await deliverWebhook(p);
      return;
    case "bitrix.sync":
      await syncLeadToBitrix(p);
      return;
    case "amo.sync":
      await syncLeadToAmo(p);
      return;
    case "sheets.sync":
      await syncLeadToSheet(p);
      return;
    case "wa_qr.send":
      await sendQueuedWaMessage(p);
      return;
    case "followup.scan":
      await processDueFollowups();
      return;
    case "maintenance.inactive":
      await processInactiveProjects();
      await housekeeping();
      return;
    default:
      throw new Error(`unknown job type ${job.type}`);
  }
}

/** One worker tick: run due jobs (concurrently) and due follow-ups. Returns how many jobs ran. */
export async function tick(concurrency = 8): Promise<number> {
  const jobs = await claimJobs(concurrency);
  await Promise.all(
    jobs.map(async (job) => {
      try {
        await handleJob(job);
        await completeJob(job.id);
      } catch (e) {
        if ((e as Error).message !== "conversation_locked_retry") await reportError(e, { where: "job", type: job.type, jobId: job.id });
        await failJob(job, e);
      }
    }),
  );
  await processDueFollowups().catch((e) => reportError(e, { where: "followups" }));
  return jobs.length;
}

export async function beat() {
  await sql`INSERT INTO heartbeats (name, beat_at) VALUES ('worker', now()) ON CONFLICT (name) DO UPDATE SET beat_at = now()`;
}

export { recoverStuckJobs };
