import { context, isSpanContextValid, propagation, ROOT_CONTEXT, SpanKind, SpanStatusCode, trace, type Attributes, type Context, type Span } from "@opentelemetry/api";

/**
 * Tracing helpers built on the OpenTelemetry API only. Without a registered SDK (see ./otel.ts) every call here is a
 * cheap no-op, so code can be instrumented unconditionally.
 */
const tracer = () => trace.getTracer("slotflow");

/** Run `fn` in a new active span; exceptions are recorded on the span and re-thrown. */
export function withSpan<T>(
  name: string,
  fn: (span: Span) => Promise<T>,
  opts: { attributes?: Attributes; kind?: SpanKind; parent?: Context } = {},
): Promise<T> {
  return tracer().startActiveSpan(name, { attributes: opts.attributes, kind: opts.kind ?? SpanKind.INTERNAL }, opts.parent ?? context.active(), async (span) => {
    try {
      return await fn(span);
    } catch (e) {
      span.recordException(e instanceof Error ? e : new Error(String(e)));
      span.setStatus({ code: SpanStatusCode.ERROR, message: e instanceof Error ? e.message : String(e) });
      throw e;
    } finally {
      span.end();
    }
  });
}

/** W3C `traceparent` of the active span, to carry the trace across the job queue. Null when not tracing. */
export function currentTraceparent(): string | null {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return carrier.traceparent ?? null;
}

/** Context to continue a trace stored by `currentTraceparent` (a fresh root when there is none). */
export function contextFromTraceparent(traceparent: string | null | undefined): Context {
  return traceparent ? propagation.extract(ROOT_CONTEXT, { traceparent }) : ROOT_CONTEXT;
}

/** trace_id / span_id of the active span, for log correlation. */
export function activeTraceIds(): { trace_id?: string; span_id?: string } {
  const sc = trace.getActiveSpan()?.spanContext();
  return sc && isSpanContextValid(sc) ? { trace_id: sc.traceId, span_id: sc.spanId } : {};
}

/**
 * postgres.js queries are lazy promises that run when awaited. Wrap one so that awaiting it records a client span
 * with the statement text. Parameters are never recorded (they hold customer data). Queries outside a trace (the
 * worker's polling loop) are left alone so they do not flood the tracing backend with root spans.
 */
export function traceQuery<Q>(query: Q, strings: unknown): Q {
  const pending = query as unknown as { then?: (ok?: unknown, fail?: unknown) => unknown };
  if (!pending || typeof pending.then !== "function" || !Array.isArray(strings) || !("raw" in strings)) return query;
  if (!trace.getActiveSpan()) return query;
  const statement = (strings as string[]).join("$?").replace(/\s+/g, " ").trim().slice(0, 1000);
  const operation = statement.split(" ", 1)[0]?.toUpperCase() || "QUERY";
  const originalThen = pending.then.bind(pending);
  let span: Span | undefined;
  pending.then = (onOk?: unknown, onFail?: unknown) => {
    span ??= tracer().startSpan(`db ${operation}`, {
      kind: SpanKind.CLIENT,
      attributes: { "db.system.name": "postgresql", "db.operation.name": operation, "db.query.text": statement },
    });
    const s = span;
    return originalThen(
      (v: unknown) => {
        s.end();
        return typeof onOk === "function" ? onOk(v) : v;
      },
      (e: unknown) => {
        s.recordException(e instanceof Error ? e : new Error(String(e)));
        s.setStatus({ code: SpanStatusCode.ERROR });
        s.end();
        if (typeof onFail === "function") return onFail(e);
        throw e;
      },
    );
  };
  return query;
}
