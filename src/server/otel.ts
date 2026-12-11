import { context, propagation, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { UndiciInstrumentation } from "@opentelemetry/instrumentation-undici";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchSpanProcessor, ParentBasedSampler, SimpleSpanProcessor, TraceIdRatioBasedSampler, TracerProvider, type SpanExporter } from "@opentelemetry/sdk-trace";

type Env = Record<string, string | undefined>;

/** OTEL_RESOURCE_ATTRIBUTES ("k=v,k=v") plus the service name. */
function resourceAttributes(e: Env, serviceName: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const pair of (e.OTEL_RESOURCE_ATTRIBUTES || "").split(",")) {
    const i = pair.indexOf("=");
    if (i > 0) attrs[decodeURIComponent(pair.slice(0, i).trim())] = decodeURIComponent(pair.slice(i + 1).trim());
  }
  attrs["service.name"] = e.OTEL_SERVICE_NAME || serviceName;
  return attrs;
}

function tracesUrl(e: Env): string | null {
  if (e.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) return e.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;
  if (e.OTEL_EXPORTER_OTLP_ENDPOINT) return `${e.OTEL_EXPORTER_OTLP_ENDPOINT.replace(/\/+$/, "")}/v1/traces`;
  return null;
}

function samplingRatio(e: Env): number {
  const r = Number(e.OTEL_TRACES_SAMPLER_ARG ?? 1);
  return Number.isFinite(r) ? Math.min(1, Math.max(0, r)) : 1;
}

export interface Telemetry {
  shutdown(): Promise<void>;
}

/**
 * Starts tracing for this process when an OTLP endpoint is configured (or a test passes an exporter); otherwise does
 * nothing and the helpers in ./telemetry stay no-ops. Spans: Next.js route handlers (Next emits them once a global
 * provider exists), outbound fetch (undici), Postgres queries and queue jobs (./telemetry).
 */
export function startTelemetry(serviceName: string, opts: { exporter?: SpanExporter; env?: Env } = {}): Telemetry | null {
  const e = opts.env ?? process.env;
  const url = tracesUrl(e);
  if (e.OTEL_SDK_DISABLED === "true" || (!url && !opts.exporter)) return null;
  const exporter = opts.exporter ?? new OTLPTraceExporter({ url: url! });
  const provider = new TracerProvider({
    resource: resourceFromAttributes(resourceAttributes(e, serviceName)),
    sampler: new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(samplingRatio(e)) }),
    spanProcessors: [opts.exporter ? new SimpleSpanProcessor({ exporter }) : new BatchSpanProcessor({ exporter, scheduledDelayMillis: 2000 })],
  });
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  trace.setGlobalTracerProvider(provider);
  const undici = new UndiciInstrumentation();
  undici.setTracerProvider(provider);
  undici.enable();
  return {
    async shutdown() {
      undici.disable();
      await provider.shutdown().catch(() => {});
      trace.disable();
      propagation.disable();
      context.disable();
    },
  };
}
