import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SpanKind, SpanStatusCode } from "@opentelemetry/api";
import { InMemorySpanExporter } from "@opentelemetry/sdk-trace";
import { sql } from "@/server/db";
import { log, redact, withLogContext } from "@/server/logger";
import { startTelemetry, type Telemetry } from "@/server/otel";
import { enqueue, type Job } from "@/server/queue";
import { withSpan } from "@/server/telemetry";
import { runJob } from "@/worker/run";

const exporter = new InMemorySpanExporter();
let telemetry: Telemetry | null = null;
beforeAll(() => {
  telemetry = startTelemetry("slotflow-test", { exporter });
});
afterAll(async () => {
  await telemetry?.shutdown();
});

const span = (name: string) => exporter.getFinishedSpans().find((s) => s.name === name);

async function enqueueInRequest(projectId: string) {
  let jobId: string | null = null;
  await withSpan("POST /api/webhooks/telegram", async () => {
    jobId = await enqueue("notify", { notificationId: "00000000-0000-0000-0000-000000000000", projectId });
  }, { kind: SpanKind.SERVER });
  const [row] = await sql`SELECT id, type, payload, attempts, max_attempts, traceparent FROM jobs WHERE id = ${jobId}`;
  return row as unknown as Job;
}

describe("tracing across the job queue (#34)", () => {
  it("is off unless an OTLP endpoint is configured", () => {
    expect(startTelemetry("x", { env: {} })).toBeNull();
    expect(startTelemetry("x", { env: { OTEL_EXPORTER_OTLP_ENDPOINT: "http://collector:4318", OTEL_SDK_DISABLED: "true" } })).toBeNull();
  });

  it("the worker's job span continues the trace of the request that enqueued the job", async () => {
    exporter.reset();
    const job = await enqueueInRequest("p-trace");
    const request = span("POST /api/webhooks/telegram")!;
    expect(job.traceparent).toBe(`00-${request.spanContext().traceId}-${request.spanContext().spanId}-01`);

    let handled = false;
    await runJob(job, async () => {
      handled = true;
    });
    const jobSpan = span("job notify")!;
    expect(handled).toBe(true);
    expect(jobSpan.spanContext().traceId).toBe(request.spanContext().traceId);
    expect(jobSpan.parentSpanContext?.spanId).toBe(request.spanContext().spanId);
    expect(jobSpan.kind).toBe(SpanKind.CONSUMER);
    expect(jobSpan.attributes["slotflow.project_id"]).toBe("p-trace");
    const [{ status }] = await sql`SELECT status FROM jobs WHERE id = ${job.id}`;
    expect(status).toBe("done");
  });

  it("a failing job marks its span as an error and is retried", async () => {
    exporter.reset();
    const job = await enqueueInRequest("p-fail");
    await runJob(job, async () => {
      throw new Error("provider down");
    });
    expect(span("job notify")!.status.code).toBe(SpanStatusCode.ERROR);
    const [{ status }] = await sql`SELECT status FROM jobs WHERE id = ${job.id}`;
    expect(status).toBe("pending");
    await sql`UPDATE jobs SET status = 'failed' WHERE id = ${job.id}`;
  });

  it("Postgres queries inside a trace become client spans with the statement, never the parameters", async () => {
    exporter.reset();
    const secret = `customer-secret-${Date.now()}`;
    await withSpan("request", async () => {
      await sql`SELECT ${secret}::text AS v`;
    });
    const db = span("db SELECT")!;
    expect(db.kind).toBe(SpanKind.CLIENT);
    expect(db.attributes["db.query.text"]).toBe("SELECT $?::text AS v");
    expect(db.parentSpanContext?.spanId).toBe(span("request")!.spanContext().spanId);
    expect(JSON.stringify(db.attributes)).not.toContain(secret);
  });

  it("queries outside a trace (the worker's polling loop) create no spans", async () => {
    exporter.reset();
    await sql`SELECT 1`;
    expect(exporter.getFinishedSpans()).toHaveLength(0);
  });
});

describe("log correlation and redaction (#35)", () => {
  function captureWarn(fn: () => Promise<void> | void) {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "warn").mockImplementation((line: string) => {
      lines.push(line);
    });
    return Promise.resolve(fn())
      .finally(() => spy.mockRestore())
      .then(() => lines.map((l) => JSON.parse(l)));
  }

  it("lines written inside a span carry its trace_id and span_id plus the project id", async () => {
    let ids: Record<string, string> = {};
    const [line] = await captureWarn(() =>
      withSpan("request", async (s) => {
        ids = { trace_id: s.spanContext().traceId, span_id: s.spanContext().spanId };
        await withLogContext({ project_id: "p1" }, async () => log.warn("slow reply"));
      }),
    );
    expect(line).toMatchObject({ level: "warn", msg: "slow reply", project_id: "p1", ...ids });
  });

  it("lines outside a span have no trace fields", async () => {
    const [line] = await captureWarn(() => log.warn("idle"));
    expect(line.trace_id).toBeUndefined();
  });

  it("secrets, contact data and customer messages never reach the log", async () => {
    // Assembled at runtime so no token-shaped literal sits in the source for secret scanners to flag.
    const fakeBotToken = ["123456789", "AA" + "x".repeat(33)].join(":");
    const [line] = await captureWarn(() =>
      log.warn("login failed for aigerim@example.kz from +7 701 234 56 78", {
        botToken: fakeBotToken,
        password: "hunter2",
        authorization: "Bearer eyJhbGciOi.payload.sig",
        text: "Здравствуйте, мой номер 87012345678",
        nested: { apiKey: "sk-live-abcdefghijklmnopqrstuv", note: "retry with sk-proj-abcdefghijklmnopqrstuv" },
        tokens_in: 42,
        projectId: "p1",
      }),
    );
    const raw = JSON.stringify(line);
    for (const leaked of ["aigerim@example.kz", "701 234 56 78", fakeBotToken, "hunter2", "eyJhbGciOi", "Здравствуйте", "abcdefghijklmnop"]) expect(raw).not.toContain(leaked);
    expect(line.msg).toBe("login failed for [email] from [phone]");
    expect(line).toMatchObject({ botToken: "[redacted]", password: "[redacted]", text: "[redacted]", tokens_in: 42, projectId: "p1" });
    expect(line.nested).toEqual({ apiKey: "[redacted]", note: "retry with [api-key]" });
  });

  it("redact leaves ordinary fields and empty values alone", () => {
    expect(redact({ where: "job", attempts: 3, token: "", list: [{ phone: null }] })).toEqual({ where: "job", attempts: 3, token: "", list: [{ phone: null }] });
  });
});
