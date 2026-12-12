import { AsyncLocalStorage } from "node:async_hooks";
import { env } from "./env";
import { activeTraceIds } from "./telemetry";

type Level = "debug" | "info" | "warn" | "error";
const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function enabled(level: Level) {
  const min = (process.env.LOG_LEVEL as Level) || (env.isTest ? "warn" : "info");
  return order[level] >= (order[min] ?? 20);
}

/**
 * Structured JSON logs (one line per event, stdout/stderr, shipped to Loki by the cluster's log agent).
 * Every line carries trace_id/span_id when a span is active and the fields of the surrounding log context
 * (project_id, job_id). Secrets and customer content are redacted before the line is written (docs/infra/logging.md).
 */
export const log = {
  debug: (msg: string, data?: Record<string, unknown>) => write("debug", msg, data),
  info: (msg: string, data?: Record<string, unknown>) => write("info", msg, data),
  warn: (msg: string, data?: Record<string, unknown>) => write("warn", msg, data),
  error: (msg: string, data?: Record<string, unknown>) => write("error", msg, data),
};

const context = new AsyncLocalStorage<Record<string, unknown>>();

/** Add fields (project_id, job_id, ...) to every log line written inside `fn`, including in awaited calls. */
export function withLogContext<T>(fields: Record<string, unknown>, fn: () => T): T {
  return context.run({ ...context.getStore(), ...fields }, fn);
}

// Keys whose values are credentials or personal data. Usage counters such as tokens_in stay visible.
const SECRET_KEY = /token|secret|passw|authorization|cookie|api_?key|private_?key|credential|signature|phone|e_?mail/i;
const COUNTER_KEY = /tokens(_?(in|out|used|total|count))?$/i;
// Keys that hold what a customer or the owner wrote, or what the model answered.
const CONTENT_KEY = new Set(["text", "content", "body", "caption", "transcript", "prompt", "reply", "answer", "question", "messagetext", "message_text", "instruction"]);
// Values that look like credentials or contact data, wherever they appear (including the message itself).
const VALUE_PATTERNS: [RegExp, string][] = [
  [/\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/g, "[telegram-token]"],
  [/\b(sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g, "[api-key]"],
  [/\bAIza[0-9A-Za-z_-]{30,}\b/g, "[api-key]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]"],
  [/\+\d[\d\s()-]{8,}\d/g, "[phone]"],
];

function scrub(text: string): string {
  return VALUE_PATTERNS.reduce((s, [re, repl]) => s.replace(re, repl), text);
}

/** Copy of `value` with secrets and customer content replaced by "[redacted]". */
export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return scrub(value);
  if (value === null || typeof value !== "object") return value;
  if (depth > 5) return "[truncated]";
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    const secret = (SECRET_KEY.test(k) && !COUNTER_KEY.test(k)) || CONTENT_KEY.has(k.toLowerCase());
    out[k] = secret && v !== null && v !== undefined && v !== "" ? "[redacted]" : redact(v, depth + 1);
  }
  return out;
}

function write(level: Level, msg: string, data?: Record<string, unknown>) {
  if (!enabled(level)) return;
  const fields = redact({ ...context.getStore(), ...data }) as Record<string, unknown>;
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg: scrub(msg), ...activeTraceIds(), ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

/** Report an exception to logs and (optionally) Sentry via its HTTP envelope API — no SDK required. */
export async function reportError(err: unknown, context: Record<string, unknown> = {}) {
  const e = err instanceof Error ? err : new Error(String(err));
  log.error(e.message, { ...context, stack: e.stack?.split("\n").slice(0, 6).join(" | ") });
  const dsn = env.sentryDsn;
  if (!dsn) return;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\//, "");
    const publicKey = u.username;
    const endpoint = `${u.protocol}//${u.host}/api/${projectId}/envelope/`;
    const eventId = crypto.randomUUID().replace(/-/g, "");
    const event = {
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: "node",
      level: "error",
      exception: { values: [{ type: e.name, value: e.message, stacktrace: undefined }] },
      extra: redact(context),
    };
    const body = [JSON.stringify({ event_id: eventId, dsn }), JSON.stringify({ type: "event" }), JSON.stringify(event)].join("\n");
    await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${publicKey}` },
      body,
    });
  } catch {
    /* never throw from the error reporter */
  }
}
