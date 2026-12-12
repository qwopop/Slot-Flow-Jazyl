import { sql } from "@/server/db";
import { processDueFollowups } from "@/server/engine/followups";
import { housekeeping, processInactiveProjects } from "@/server/engine/maintenance";
import { deliverNotification, deliverWebhook } from "@/server/engine/notify";
import { processReplyJob } from "@/server/engine/reply";
import { sendQueuedWaMessage } from "@/server/channels/whatsapp-qr";
import { syncLeadToBitrix } from "@/server/integrations/bitrix24";
import { syncLeadToAmo } from "@/server/integrations/amocrm";
import { syncLeadToAirtable } from "@/server/integrations/airtable";
import { syncLeadToSheet } from "@/server/integrations/google-sheets";
import { indexDocument } from "@/server/knowledge";
import { reportError, withLogContext } from "@/server/logger";
import { SpanKind, SpanStatusCode } from "@opentelemetry/api";
import { claimJobs, completeJob, failJob, recoverStuckJobs, type Job } from "@/server/queue";
import { contextFromTraceparent, withSpan } from "@/server/telemetry";

async function handleJob(job: Job) {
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
    case "airtable.sync":
      await syncLeadToAirtable(p);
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
  await Promise.all(jobs.map((job) => runJob(job)));
  await processDueFollowups().catch((e) => reportError(e, { where: "followups" }));
  return jobs.length;
}

/**
 * Run one claimed job in its own span. The span continues the trace of the request that enqueued the job, and every
 * log line written while it runs carries the job id and the project id.
 */
export function runJob(job: Job, handler: (job: Job) => Promise<void> = handleJob): Promise<void> {
  const projectId = typeof job.payload?.projectId === "string" ? job.payload.projectId : undefined;
  const attributes = { "messaging.system": "postgres", "messaging.operation.name": "process", "slotflow.job.type": job.type, "slotflow.job.attempt": job.attempts, ...(projectId ? { "slotflow.project_id": projectId } : {}) };
  return withLogContext({ job_id: job.id, job_type: job.type, ...(projectId ? { project_id: projectId } : {}) }, () =>
    withSpan(
      `job ${job.type}`,
      async (span) => {
        try {
          await handler(job);
          await completeJob(job.id);
        } catch (e) {
          span.recordException(e instanceof Error ? e : new Error(String(e)));
          span.setStatus({ code: SpanStatusCode.ERROR, message: (e as Error).message });
          if ((e as Error).message !== "conversation_locked_retry") await reportError(e, { where: "job", type: job.type, jobId: job.id });
          await failJob(job, e);
        }
      },
      { kind: SpanKind.CONSUMER, parent: contextFromTraceparent(job.traceparent), attributes },
    ),
  );
}

export async function beat() {
  await sql`INSERT INTO heartbeats (name, beat_at) VALUES ('worker', now()) ON CONFLICT (name) DO UPDATE SET beat_at = now()`;
}

export { recoverStuckJobs };
