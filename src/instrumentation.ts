/**
 * Runs once when the Next.js server starts (see node_modules/next/dist/docs, instrumentation.md).
 * Next.js already handles SIGTERM / SIGINT itself (finishes in-flight requests, then exits); this only flips
 * readiness to 503 at the start of shutdown so Kubernetes stops routing new requests to the pod.
 * It also starts OpenTelemetry tracing when OTEL_EXPORTER_OTLP_ENDPOINT is set: Next.js then emits a span per request
 * (continuing the caller's `traceparent`), and src/server/otel.ts adds outbound fetch, Postgres and queue spans.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Load-test mode (#37) fakes external APIs before anything can call them; refuses to start on prod.
  const { startLoadTestMode } = await import("./server/load-test");
  startLoadTestMode();
  const { startTelemetry } = await import("./server/otel");
  const telemetry = startTelemetry("slotflow-web");
  const { startDraining } = await import("./server/lifecycle");
  for (const sig of ["SIGTERM", "SIGINT"] as const)
    process.once(sig, () => {
      startDraining();
      // Next exits as soon as in-flight requests finish; flush buffered spans on the way out.
      void telemetry?.shutdown();
    });
}
