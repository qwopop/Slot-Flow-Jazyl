/**
 * AI On-Call Responder (#63). Every production alert gets a first diagnosis attached: suspected root cause, affected
 * endpoint, the recent commit diff and a recommended rollback or fix.
 *
 * Strictly read-only: the only way this module reaches the outside is `ReadOnly.get`, which sends GET requests and
 * nothing else (Prometheus and Loki and Tempo query APIs, the GitHub commits API). It holds no kubectl, no write token and no
 * database credentials. Evidence is redacted (emails, phone numbers, bearer tokens, long secrets) before it goes to a model
 * or to a phone. Without a model key the diagnosis is rule-based, so the packet still arrives when the model does not.
 *
 * Wiring: Alertmanager sends a webhook to `oncall-cli.ts serve` next to the plain Telegram alert (infra/k8s/platform/alerting).
 */

import { timingSafeEqual } from "node:crypto";

export type FetchFn = typeof fetch;

export interface Alert {
  alertname: string;
  status: "firing" | "resolved";
  severity: string;
  namespace: string;
  summary: string;
  startsAt: string;
  runbook?: string;
}

interface Commit {
  sha: string;
  subject: string;
  author: string;
  date: string;
}

export interface Evidence {
  metrics: { name: string; value: string }[];
  errorLogs: string[];
  traces: { traceId: string; endpoint: string }[];
  commits: Commit[];
  latestDiff: { sha: string; files: { filename: string; additions: number; deletions: number; patch: string }[] } | null;
  /** What could not be read (a source was down): the packet says so instead of pretending. */
  gaps: string[];
}

export interface Diagnosis {
  rootCause: string;
  endpoint: string;
  recommendation: string;
  confidence: "low" | "medium" | "high";
  source: "rules" | "model";
}

export interface Sources {
  prometheusUrl: string;
  lokiUrl: string;
  tempoUrl: string;
  githubRepo: string;
  githubToken?: string;
  /** Helm release and branch used in the rollback command. */
  release?: string;
  branch?: string;
}

/** The only door to the outside world: GET. Anything else is a programming error and throws. */
export class ReadOnly {
  readonly requests: string[] = [];
  constructor(private readonly f: FetchFn = fetch, private readonly token?: string) {}

  async get<T>(url: string): Promise<T> {
    this.requests.push(`GET ${url}`);
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.token && url.startsWith("https://api.github.com/")) headers.authorization = `Bearer ${this.token}`;
    const res = await this.f(url, { method: "GET", headers, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
    return (await res.json()) as T;
  }
}

const REDACTIONS: [RegExp, string][] = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]"],
  [/\+?\d[\d\s().-]{8,}\d/g, "[number]"],
  [/\b(?:sk|pk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{16,}\b/g, "[secret]"],
  [/\b[A-Fa-f0-9]{40,}\b/g, "[secret]"],
  [/(token|secret|password|api_?key)(["'=: ]+)[^\s"',}]+/gi, "$1$2[redacted]"],
];

export function redact(text: string): string {
  return REDACTIONS.reduce((t, [re, to]) => t.replace(re, to), text);
}

/** Metrics worth showing for every alert, as PromQL against the cluster's Prometheus. */
const METRICS: { name: string; query: (ns: string) => string }[] = [
  { name: "5xx ratio (5 min)", query: () => 'sum(rate(traefik_service_requests_total{service=~"slotflow-.*-web-.*",code=~"5.."}[5m])) / clamp_min(sum(rate(traefik_service_requests_total{service=~"slotflow-.*-web-.*"}[5m])), 1e-9)' },
  { name: "p95 latency seconds (5 min)", query: () => 'histogram_quantile(0.95, sum by (le) (rate(traefik_service_request_duration_seconds_bucket{service=~"slotflow-.*-web-.*"}[5m])))' },
  { name: "requests per second", query: () => 'sum(rate(traefik_service_requests_total{service=~"slotflow-.*-web-.*"}[5m]))' },
  { name: "oldest due job (seconds)", query: (ns) => `max(cnpg_slotflow_queue_oldest_due_seconds{namespace="${ns}"})` },
  { name: "worker heartbeat age (seconds)", query: (ns) => `min(cnpg_slotflow_worker_heartbeat_age_seconds{namespace="${ns}"})` },
  { name: "web pods available", query: (ns) => `sum(kube_deployment_status_replicas_available{namespace="${ns}",deployment=~".*-web"})` },
];

const NAMESPACE = /^[a-z0-9-]{1,63}$/;

async function readMetrics(ro: ReadOnly, s: Sources, ns: string, gaps: string[]) {
  const out: Evidence["metrics"] = [];
  for (const m of METRICS) {
    try {
      const r = await ro.get<{ data?: { result?: { value?: [number, string] }[] } }>(`${s.prometheusUrl}/api/v1/query?query=${encodeURIComponent(m.query(ns))}`);
      const v = r.data?.result?.[0]?.value?.[1];
      if (v !== undefined && v !== "NaN") out.push({ name: m.name, value: String(Math.round(Number(v) * 1000) / 1000) });
    } catch (e) {
      gaps.push(`metrics: ${(e as Error).message}`);
      break; // one failure means the source is down; do not hammer it six times
    }
  }
  return out;
}

async function readLogs(ro: ReadOnly, s: Sources, ns: string, gaps: string[]) {
  try {
    const q = `{k8s_namespace_name="${ns}"} | json | level="error"`;
    const end = Date.now() * 1e6;
    const r = await ro.get<{ data?: { result?: { values?: [string, string][] }[] } }>(`${s.lokiUrl}/loki/api/v1/query_range?query=${encodeURIComponent(q)}&limit=30&start=${end - 15 * 60 * 1e9}&end=${end}&direction=backward`);
    return (r.data?.result ?? []).flatMap((x) => x.values ?? []).map(([, line]) => redact(line).slice(0, 300)).slice(0, 30);
  } catch (e) {
    gaps.push(`logs: ${(e as Error).message}`);
    return [];
  }
}

async function readTraces(ro: ReadOnly, s: Sources, ns: string, gaps: string[]) {
  try {
    const q = `{ status = error && resource.k8s.namespace.name = "${ns}" }`;
    const r = await ro.get<{ traces?: { traceID: string; rootTraceName?: string; rootServiceName?: string }[] }>(`${s.tempoUrl}/api/search?q=${encodeURIComponent(q)}&limit=10`);
    return (r.traces ?? []).map((t) => ({ traceId: t.traceID, endpoint: redact(t.rootTraceName ?? t.rootServiceName ?? "unknown") }));
  } catch (e) {
    gaps.push(`traces: ${(e as Error).message}`);
    return [];
  }
}

async function readCommits(ro: ReadOnly, s: Sources, gaps: string[]) {
  const base = `https://api.github.com/repos/${s.githubRepo}`;
  try {
    const list = await ro.get<{ sha: string; commit: { message: string; author: { name: string; date: string } } }[]>(`${base}/commits?sha=${encodeURIComponent(s.branch ?? "main")}&per_page=5`);
    const commits = list.map((c) => ({ sha: c.sha.slice(0, 7), subject: c.commit.message.split("\n")[0].slice(0, 120), author: c.commit.author.name, date: c.commit.author.date }));
    let latestDiff: Evidence["latestDiff"] = null;
    if (list[0]) {
      const one = await ro.get<{ files?: { filename: string; additions: number; deletions: number; patch?: string }[] }>(`${base}/commits/${list[0].sha}`);
      latestDiff = { sha: list[0].sha.slice(0, 7), files: (one.files ?? []).slice(0, 6).map((f) => ({ filename: f.filename, additions: f.additions, deletions: f.deletions, patch: redact((f.patch ?? "").slice(0, 600)) })) };
    }
    return { commits, latestDiff };
  } catch (e) {
    gaps.push(`git: ${(e as Error).message}`);
    return { commits: [] as Commit[], latestDiff: null };
  }
}

/** Reads logs, traces, metrics and recent commits for one alert. Never writes, never throws for a missing source. */
export async function collectEvidence(alert: Alert, s: Sources, ro: ReadOnly): Promise<Evidence> {
  const ns = NAMESPACE.test(alert.namespace) ? alert.namespace : "slotflow-prod";
  const gaps: string[] = [];
  const [metrics, errorLogs, traces, git] = await Promise.all([readMetrics(ro, s, ns, gaps), readLogs(ro, s, ns, gaps), readTraces(ro, s, ns, gaps), readCommits(ro, s, gaps)]);
  return { metrics, errorLogs, traces, commits: git.commits, latestDiff: git.latestDiff, gaps };
}

const RUNBOOK_FIX: Record<string, string> = {
  SlotflowDown: "check pod events (image pull, OOMKilled, probes); after a deploy roll back",
  SlotflowErrorBudgetFastBurn: "find the failing step in the trace; after a deploy roll back; for an external API check the circuit breaker and model fallback",
  SlotflowErrorBudgetSlowBurn: "open a ticket; find the failing step in the trace",
  SlotflowLatencyP95High: "find the slowest span (usually a database span) and check the HPA and database load",
  SlotflowQueueBacklog: "check the worker and the LLM provider; scale the worker to 3 replicas if it is only slow",
  SlotflowWorkerStalled: "read the previous worker logs; a crash at startup after a deploy means roll back",
  SlotflowJobsFailing: "read last_error of the failed jobs; usually one external API",
  SlotflowDatabaseDown: "check the CloudNativePG cluster and its pods; failover is automatic, restore only as a last resort",
  SlotflowDatabaseDiskFilling: "expand the volume or prune; check for a runaway table",
  SlotflowPodCrashLooping: "read the previous logs of the crashing pod; after a deploy roll back",
};
const DEPLOY_SENSITIVE = new Set(["SlotflowDown", "SlotflowErrorBudgetFastBurn", "SlotflowErrorBudgetSlowBurn", "SlotflowLatencyP95High", "SlotflowWorkerStalled", "SlotflowPodCrashLooping", "SlotflowJobsFailing"]);

function topEndpoint(e: Evidence): string {
  const counts = new Map<string, number>();
  const bump = (k: string) => counts.set(k, (counts.get(k) ?? 0) + 1);
  // Trace root names are route templates ("POST /api/widget/[key]"), raw logged paths carry ids: prefer the templates.
  for (const t of e.traces) bump(t.endpoint);
  if (counts.size) return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  for (const line of e.errorLogs) {
    const m = line.match(/"(?:path|url|route)"\s*:\s*"([^"?]+)/) ?? line.match(/\b(GET|POST|PUT|PATCH|DELETE) (\/[^\s"?]*)/);
    if (m) bump(m.length === 3 ? `${m[1]} ${m[2]}` : m[1]);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "unknown";
}

function topError(e: Evidence): string | null {
  const counts = new Map<string, number>();
  for (const line of e.errorLogs) {
    const msg = (line.match(/"msg"\s*:\s*"((?:[^"\\]|\\.){3,160})"/)?.[1] ?? line.slice(0, 100)).replace(/\\"/g, '"');
    counts.set(msg, (counts.get(msg) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? `${top[0]} (${top[1]}x in 15 min)` : null;
}

/** Rule-based diagnosis: used when there is no model key or the model answer is unusable. */
export function ruleDiagnosis(alert: Alert, e: Evidence, s: Pick<Sources, "release">): Diagnosis {
  const endpoint = topEndpoint(e);
  const started = Date.parse(alert.startsAt);
  const recent = e.commits.find((c) => Number.isFinite(started) && started - Date.parse(c.date) >= 0 && started - Date.parse(c.date) < 60 * 60_000);
  const err = topError(e);
  const release = s.release ?? "slotflow";
  const fix = RUNBOOK_FIX[alert.alertname] ?? "follow the runbook of this alert";
  if (recent && DEPLOY_SENSITIVE.has(alert.alertname)) {
    return {
      rootCause: `Started within an hour of commit ${recent.sha} ("${recent.subject}" by ${recent.author})${err ? `; most frequent error: ${err}` : ""}`,
      endpoint,
      recommendation: `Roll back: helm -n ${alert.namespace} rollback ${release}; then reproduce ${recent.sha} on dev. Otherwise: ${fix}`,
      confidence: err ? "medium" : "low",
      source: "rules",
    };
  }
  return {
    rootCause: err ? `Most frequent error: ${err}` : "No recent deploy and no error pattern in the logs; likely load or an external dependency",
    endpoint,
    recommendation: fix,
    confidence: err ? "medium" : "low",
    source: "rules",
  };
}

export type Llm = (prompt: string) => Promise<string>;

/** Chat-completions call against any OpenAI-compatible endpoint (OpenAI, Gemini, OpenRouter, Groq). */
export function openAiCompatibleLlm(opts: { baseUrl: string; apiKey: string; model: string }, f: FetchFn = fetch): Llm {
  return async (prompt) => {
    const res = await f(`${opts.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
      body: JSON.stringify({ model: opts.model, temperature: 0, messages: [{ role: "user", content: prompt }] }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`model answered ${res.status}`);
    return ((await res.json()) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? "";
  };
}

function evidencePrompt(alert: Alert, e: Evidence, rules: Diagnosis): string {
  return [
    "You are the on-call assistant of a small SaaS. You can only read; you cannot change anything. Use ONLY the evidence below. If it does not support a cause, say so and set confidence to low.",
    `Alert: ${alert.alertname} (${alert.severity}) in ${alert.namespace} since ${alert.startsAt}: ${alert.summary}`,
    `Metrics: ${e.metrics.map((m) => `${m.name}=${m.value}`).join("; ") || "none"}`,
    `Recent commits: ${e.commits.map((c) => `${c.sha} ${c.date} ${c.subject}`).join(" | ") || "none"}`,
    `Latest commit diff: ${e.latestDiff?.files.map((f) => `${f.filename} +${f.additions}/-${f.deletions}`).join(", ") ?? "none"}`,
    `Error logs (redacted):\n${e.errorLogs.slice(0, 12).join("\n") || "none"}`,
    `Failing traces: ${e.traces.map((t) => t.endpoint).join(", ") || "none"}`,
    `Rule-based first guess: ${rules.rootCause}`,
    'Answer with JSON only: {"rootCause":"one or two sentences","endpoint":"affected endpoint or unknown","recommendation":"rollback or fix, one sentence","confidence":"low|medium|high"}',
  ].join("\n");
}

export async function diagnose(alert: Alert, e: Evidence, opts: { llm?: Llm; release?: string } = {}): Promise<Diagnosis> {
  const rules = ruleDiagnosis(alert, e, { release: opts.release });
  if (!opts.llm) return rules;
  try {
    const text = await opts.llm(evidencePrompt(alert, e, rules));
    const j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as Partial<Diagnosis>;
    if (!j.rootCause || !j.recommendation) return rules;
    const confidence = j.confidence === "high" || j.confidence === "medium" ? j.confidence : "low";
    return { rootCause: redact(String(j.rootCause)).slice(0, 400), endpoint: redact(String(j.endpoint ?? rules.endpoint)).slice(0, 120), recommendation: redact(String(j.recommendation)).slice(0, 400), confidence, source: "model" };
  } catch {
    return rules;
  }
}

/** The text attached to the phone alert (Telegram, HTML-escaped, within the 4096-character limit). */
export function renderPacket(alert: Alert, e: Evidence, d: Diagnosis): string {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const lines = [
    `🩺 <b>Diagnosis for ${esc(alert.alertname)}</b> (${esc(alert.namespace)}, ${d.source}, confidence ${d.confidence})`,
    `<b>Suspected cause:</b> ${esc(d.rootCause)}`,
    `<b>Affected endpoint:</b> ${esc(d.endpoint)}`,
    `<b>Recommended:</b> ${esc(d.recommendation)}`,
  ];
  if (e.commits.length) lines.push(`<b>Recent commits:</b>\n${e.commits.slice(0, 3).map((c) => `• ${c.sha} ${esc(c.subject)} (${esc(c.author)}, ${c.date.slice(0, 16).replace("T", " ")})`).join("\n")}`);
  if (e.latestDiff) lines.push(`<b>Latest diff (${e.latestDiff.sha}):</b> ${e.latestDiff.files.map((f) => `${esc(f.filename)} +${f.additions}/-${f.deletions}`).join(", ")}`);
  if (e.metrics.length) lines.push(`<b>Metrics:</b> ${e.metrics.map((m) => `${esc(m.name)} ${m.value}`).join("; ")}`);
  if (e.traces.length) lines.push(`<b>Failing traces:</b> ${e.traces.slice(0, 3).map((t) => t.traceId.slice(0, 12)).join(", ")}`);
  if (e.gaps.length) lines.push(`⚠️ <b>Not readable:</b> ${esc(e.gaps.join("; "))}`);
  lines.push("<i>Read-only analysis. Nothing was changed.</i>");
  return lines.join("\n").slice(0, 4000);
}

export interface Notifier {
  send(text: string): Promise<void>;
}

export function telegramNotifier(botToken: string, chatId: string, f: FetchFn = fetch): Notifier {
  return {
    async send(text) {
      const res = await f(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Telegram answered ${res.status}`);
    },
  };
}

/** One alert, end to end: read, diagnose, send. A failure to read a source shows up as a gap in the packet, never as silence. */
export async function respond(alert: Alert, deps: { sources: Sources; ro: ReadOnly; notifier: Notifier; llm?: Llm }) {
  const evidence = await collectEvidence(alert, deps.sources, deps.ro);
  const diagnosis = await diagnose(alert, evidence, { llm: deps.llm, release: deps.sources.release });
  await deps.notifier.send(renderPacket(alert, evidence, diagnosis));
  return { evidence, diagnosis };
}

/** Parses an Alertmanager webhook body (version 4) into alerts; resolved ones are skipped. */
export function parseAlertmanager(body: unknown): Alert[] {
  const b = body as { alerts?: { status?: string; labels?: Record<string, string>; annotations?: Record<string, string>; startsAt?: string }[] };
  return (b.alerts ?? [])
    .filter((a) => a.status === "firing")
    .map((a) => ({
      alertname: a.labels?.alertname ?? "unknown",
      status: "firing" as const,
      severity: a.labels?.severity ?? "unknown",
      namespace: a.labels?.namespace ?? (a.labels?.env ? `slotflow-${a.labels.env}` : "slotflow-prod"),
      summary: a.annotations?.summary ?? "",
      startsAt: a.startsAt ?? new Date().toISOString(),
      runbook: a.annotations?.runbook,
    }));
}

/**
 * Alertmanager webhook receiver logic. The bearer token (a Secret shared with Alertmanager) is compared in constant time;
 * an alert is diagnosed once (same name, namespace and start time), and the answer to Alertmanager never waits for the
 * diagnosis, so the plain phone alert is not delayed by it.
 */
export function webhookHandler(opts: { token: string; run: (a: Alert) => Promise<unknown>; onError?: (e: unknown) => void }) {
  const seen = new Map<string, number>();
  return async (authorization: string | undefined, body: unknown): Promise<{ status: number; started: number }> => {
    const given = Buffer.from(authorization ?? "");
    const want = Buffer.from(`Bearer ${opts.token}`);
    if (!opts.token || given.length !== want.length || !timingSafeEqual(given, want)) return { status: 401, started: 0 };
    const now = Date.now();
    for (const [k, t] of seen) if (now - t > 3600_000) seen.delete(k);
    let started = 0;
    for (const alert of parseAlertmanager(body)) {
      const key = `${alert.alertname}|${alert.namespace}|${alert.startsAt}`;
      if (seen.has(key)) continue;
      seen.set(key, now);
      started++;
      void opts.run(alert).catch((e) => opts.onError?.(e));
    }
    return { status: 200, started };
  };
}
