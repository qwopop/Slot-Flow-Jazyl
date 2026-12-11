# Logs and traces: what is recorded and why

Requirement 3.5 asks for structured logs correlated with `trace_id` and for zero PII or secrets in them. This page lists
every field SlotFlow writes, where it goes, and what is kept out. Code: `src/server/logger.ts`, `src/server/telemetry.ts`,
`src/server/otel.ts`; tests: `tests/telemetry.test.ts`.

## Path of one request

```
customer message -> Traefik (starts or continues the W3C trace, access log)
  -> web pod: Next.js span "POST /api/webhooks/..." -> span "ingest message" -> db spans
     -> enqueue(): the job row stores the current `traceparent`
  -> worker pod: span "job reply" (parent = the stored traceparent) -> db spans -> outbound fetch spans (LLM, Telegram)
```

Traces go to the OTel Collector over OTLP/HTTP (`OTEL_EXPORTER_OTLP_ENDPOINT`) and on to Tempo. Log lines go to stdout,
the node agent (`infra/k8s/platform/values/otel-agent.yaml`) ships them to Loki, and Grafana links a log line to its
trace through the `trace_id` field. With no OTLP endpoint (local development, tests) tracing is off and costs nothing.

## Log line fields

| Field | When | Why |
|---|---|---|
| `t`, `level`, `msg` | always | time (UTC ISO-8601), severity, what happened |
| `trace_id`, `span_id` | a span is active | jump from a log line to the full trace in Tempo |
| `project_id` | inside message ingest and queued jobs | which business the event belongs to. SlotFlow has no end-user accounts, so the project plays the role of `user_id` from the brief |
| `job_id`, `job_type` | inside a worker job | find retries of the same job |
| `where`, `type`, `jobId`, `stack` | errors (`reportError`) | locate the failing code; the stack is cut to 6 frames |
| other fields | as passed by the caller | ids, counts and durations only |

Span attributes: `slotflow.project_id`, `slotflow.channel`, `slotflow.job.type`, `slotflow.job.attempt`,
`db.query.text` (the SQL text with `$?` placeholders, never the parameter values), and the standard HTTP attributes from
Next.js and undici (method, route, status, host; no headers or bodies).

## What never reaches a log line

Redaction happens in the logger itself, so it applies to every call site:

- **Credential keys**: any field whose name contains `token`, `secret`, `passw`, `authorization`, `cookie`, `api_key`,
  `private_key`, `credential` or `signature` becomes `[redacted]`. Usage counters such as `tokens_in` stay readable.
- **Contact data keys**: `phone` and `email` fields become `[redacted]`.
- **Customer content keys**: `text`, `content`, `body`, `caption`, `transcript`, `prompt`, `reply`, `answer`,
  `question`, `message_text` and `instruction` become `[redacted]`. Message text lives only in the database.
- **Values anywhere** (including the message itself and nested objects): Telegram bot tokens, `sk-`/`pk-` API keys,
  Google API keys and `Bearer` tokens are replaced; e-mail addresses become `[email]`, international phone numbers
  `[phone]`.
- Error reports sent to Sentry get the same redaction.

The OTel Collector drops `user.email`, `user.phone`, `authorization` and `cookie` attributes and hashes `enduser.id` as a
second line of defence (`infra/k8s/platform/values/otel-collector.yaml`).

## Retention

Loki keeps logs 7 days, Tempo keeps traces 3 days, Prometheus metrics 7 days on the local cluster and 15 days in Azure.
