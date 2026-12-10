import { env } from "./env";

type Level = "debug" | "info" | "warn" | "error";
const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function enabled(level: Level) {
  const min = (process.env.LOG_LEVEL as Level) || (env.isTest ? "warn" : "info");
  return order[level] >= (order[min] ?? 20);
}

/** Structured JSON logs. Never pass secrets or message content at info level. */
export const log = {
  debug: (msg: string, data?: Record<string, unknown>) => write("debug", msg, data),
  info: (msg: string, data?: Record<string, unknown>) => write("info", msg, data),
  warn: (msg: string, data?: Record<string, unknown>) => write("warn", msg, data),
  error: (msg: string, data?: Record<string, unknown>) => write("error", msg, data),
};

function write(level: Level, msg: string, data?: Record<string, unknown>) {
  if (!enabled(level)) return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...data });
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
      extra: context,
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
