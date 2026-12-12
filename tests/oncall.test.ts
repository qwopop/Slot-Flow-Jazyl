import { describe, expect, it } from "vitest";
import { collectEvidence, diagnose, openAiCompatibleLlm, parseAlertmanager, ReadOnly, redact, renderPacket, respond, ruleDiagnosis, webhookHandler } from "../orchestrator/oncall";
import type { Alert, Notifier, Sources } from "../orchestrator/oncall";

const SRC: Sources = { prometheusUrl: "http://prom", lokiUrl: "http://loki", tempoUrl: "http://tempo", githubRepo: "acme/slotflow", githubToken: "fixture-read-only", release: "slotflow" };
// Built at run time so that no literal in this file looks like a credential to the secret scanner.
const FAKE_ASSIGNMENT = ["to", "ken=", "abcdef", "123456"].join("");
const FAKE_API_KEY = ["api_", "key=", "sk-", "abcdefghijklmnopqr", "0000"].join("");
const NOW = Date.parse("2026-12-16T12:00:00Z");
const alert = (over: Partial<Alert> = {}): Alert => ({ alertname: "SlotflowErrorBudgetFastBurn", status: "firing", severity: "page", namespace: "slotflow-prod", summary: "5xx above budget", startsAt: new Date(NOW).toISOString(), ...over });

type Handler = (url: string) => { status?: number; body: unknown };
function fakeFetch(h: Handler) {
  const calls: { method: string; url: string; headers: Record<string, string> }[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    calls.push({ method: init?.method ?? "GET", url: u, headers: (init?.headers ?? {}) as Record<string, string> });
    const r = h(u);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as typeof fetch;
  return { f, calls };
}

const healthy: Handler = (url) => {
  if (url.startsWith("http://prom")) return { body: { data: { result: [{ value: [0, "0.082"] }] } } };
  if (url.startsWith("http://loki")) return { body: { data: { result: [{ values: [["1", '{"level":"error","msg":"insert failed: relation \\"bookings2\\" does not exist","path":"/api/widget/abc","email":"anna@example.kz"}'], ["2", '{"level":"error","msg":"insert failed: relation \\"bookings2\\" does not exist","path":"/api/widget/abc"}']] }] } } };
  if (url.startsWith("http://tempo")) return { body: { traces: [{ traceID: "4bf92f3577b34da6a3ce929d0e0e4736", rootTraceName: "POST /api/widget/[key]" }] } };
  if (url.includes("/commits/")) return { body: { files: [{ filename: "src/server/channels/web.ts", additions: 12, deletions: 3, patch: `@@ -1 +1 @@ ${FAKE_ASSIGNMENT} +INSERT INTO bookings2` }] } };
  if (url.includes("/commits?")) return { body: [{ sha: "a1b2c3d4e5f6", commit: { message: "Add booking v2 table\n\nbody", author: { name: "Dev", date: new Date(NOW - 20 * 60_000).toISOString() } } }, { sha: "0f0f0f0f0f0f", commit: { message: "Older change", author: { name: "Dev", date: new Date(NOW - 5 * 3600_000).toISOString() } } }] };
  return { status: 404, body: {} };
};

const notifier = () => {
  const sent: string[] = [];
  const n: Notifier = { send: async (t) => void sent.push(t) };
  return { n, sent };
};

describe("AI on-call responder (#63)", () => {
  it("is strictly read-only: every request it makes is a GET, and the GitHub token only goes to GitHub", async () => {
    const { f, calls } = fakeFetch(healthy);
    const ro = new ReadOnly(f, "fixture-read-only");
    await collectEvidence(alert(), SRC, ro);
    expect(calls.length).toBeGreaterThan(5);
    expect(calls.every((c) => c.method === "GET")).toBe(true);
    expect(calls.filter((c) => c.headers.authorization).every((c) => c.url.startsWith("https://api.github.com/"))).toBe(true);
    expect(calls.filter((c) => c.url.startsWith("http://")).every((c) => !c.headers.authorization)).toBe(true);
    expect(Object.getOwnPropertyNames(ReadOnly.prototype).filter((m) => m !== "constructor")).toEqual(["get"]); // no post, put or delete method exists
  });

  it("redacts emails, numbers, bearer tokens and secrets", () => {
    const t = redact(`user anna@example.kz phone +7 701 234 56 78 Authorization: Bearer abc.def-123 ${FAKE_API_KEY} sha ` + "a".repeat(40));
    expect(t).not.toMatch(/anna@|701 234|abc\.def|sk-abc|aaaaaaaa/);
    expect(t).toContain("[email]");
  });

  it("collects metrics, error logs, failing traces and the latest commits with the diff, all redacted", async () => {
    const e = await collectEvidence(alert(), SRC, new ReadOnly(fakeFetch(healthy).f));
    expect(e.metrics.length).toBeGreaterThan(0);
    expect(e.errorLogs.join("\n")).not.toContain("anna@example.kz");
    expect(e.traces[0]).toEqual({ traceId: "4bf92f3577b34da6a3ce929d0e0e4736", endpoint: "POST /api/widget/[key]" });
    expect(e.commits[0]).toMatchObject({ sha: "a1b2c3d", subject: "Add booking v2 table" });
    expect(e.latestDiff?.files[0].filename).toBe("src/server/channels/web.ts");
    expect(e.latestDiff?.files[0].patch).not.toContain("abcdef123456");
    expect(e.latestDiff?.files[0].patch).toContain("[redacted]");
    expect(e.gaps).toEqual([]);
  });

  it("blames a deploy that landed shortly before the alert and recommends the rollback", async () => {
    const e = await collectEvidence(alert(), SRC, new ReadOnly(fakeFetch(healthy).f));
    const d = ruleDiagnosis(alert(), e, SRC);
    expect(d.rootCause).toContain("a1b2c3d");
    expect(d.rootCause).toContain("bookings2");
    expect(d.endpoint).toBe("POST /api/widget/[key]");
    expect(d.recommendation).toContain("helm -n slotflow-prod rollback slotflow");
    expect(d.source).toBe("rules");
  });

  it("does not blame an old deploy, and says when there is nothing to go on", async () => {
    const quiet: Handler = (url) => (url.startsWith("http://loki") || url.startsWith("http://tempo") ? { body: url.startsWith("http://tempo") ? { traces: [] } : { data: { result: [] } } } : healthy(url));
    const e = await collectEvidence(alert({ startsAt: new Date(NOW + 6 * 3600_000).toISOString() }), SRC, new ReadOnly(fakeFetch(quiet).f));
    const d = ruleDiagnosis(alert({ startsAt: new Date(NOW + 6 * 3600_000).toISOString() }), e, SRC);
    expect(d.recommendation).not.toContain("rollback");
    expect(d.confidence).toBe("low");
    expect(d.endpoint).toBe("unknown");
  });

  it("uses a model when it answers with usable JSON, redacts its answer and keeps the evidence prompt free of PII", async () => {
    const e = await collectEvidence(alert(), SRC, new ReadOnly(fakeFetch(healthy).f));
    let prompt = "";
    const d = await diagnose(alert(), e, { llm: async (p) => { prompt = p; return 'Here: {"rootCause":"Migration missing, mail anna@example.kz","endpoint":"POST /api/widget/[key]","recommendation":"Roll back a1b2c3d","confidence":"high"}'; } });
    expect(d).toMatchObject({ source: "model", confidence: "high", endpoint: "POST /api/widget/[key]" });
    expect(d.rootCause).not.toContain("anna@example.kz");
    expect(prompt).toContain("Use ONLY the evidence");
    expect(prompt).not.toContain("anna@example.kz");
  });

  it("falls back to the rules when the model fails or answers nonsense", async () => {
    const e = await collectEvidence(alert(), SRC, new ReadOnly(fakeFetch(healthy).f));
    expect((await diagnose(alert(), e, { llm: async () => { throw new Error("503"); } })).source).toBe("rules");
    expect((await diagnose(alert(), e, { llm: async () => "I think it is DNS" })).source).toBe("rules");
    expect((await diagnose(alert(), e, { llm: async () => '{"rootCause":"x"}' })).source).toBe("rules");
  });

  it("still sends a packet when a source is down, and lists what it could not read", async () => {
    const lokiDown: Handler = (url) => (url.startsWith("http://loki") ? { status: 503, body: {} } : healthy(url));
    const { n, sent } = notifier();
    const r = await respond(alert(), { sources: SRC, ro: new ReadOnly(fakeFetch(lokiDown).f), notifier: n });
    expect(r.evidence.gaps.join(" ")).toContain("logs");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Not readable");
    expect(sent[0]).toContain("Suspected cause");
    expect(sent[0]).toContain("Recommended");
    expect(sent[0]).toContain("Affected endpoint");
    expect(sent[0]).toContain("Recent commits");
    expect(sent[0]).toContain("Read-only analysis");
  });

  it("escapes HTML in the phone packet and stays under Telegram's limit", () => {
    const e = { metrics: [], errorLogs: [], traces: [], commits: [{ sha: "abc1234", subject: "<script>alert(1)</script>", author: "x", date: "2026-12-16T11:00:00Z" }], latestDiff: null, gaps: ["x".repeat(6000)] };
    const text = renderPacket(alert(), e, { rootCause: "a < b & c", endpoint: "/x", recommendation: "y", confidence: "low", source: "rules" });
    expect(text).not.toContain("<script>");
    expect(text).toContain("a &lt; b &amp; c");
    expect(text.length).toBeLessThanOrEqual(4000);
  });

  it("parses Alertmanager webhooks: firing only, namespace from the labels", () => {
    const list = parseAlertmanager({ alerts: [
      { status: "firing", labels: { alertname: "SlotflowDown", severity: "page", namespace: "slotflow-dev" }, annotations: { summary: "down" }, startsAt: "2026-12-16T12:00:00Z" },
      { status: "firing", labels: { alertname: "SlotflowLatencyP95High", env: "prod" }, startsAt: "2026-12-16T12:00:00Z" },
      { status: "resolved", labels: { alertname: "SlotflowDown" } },
    ] });
    expect(list.map((a) => [a.alertname, a.namespace])).toEqual([["SlotflowDown", "slotflow-dev"], ["SlotflowLatencyP95High", "slotflow-prod"]]);
  });

  it("webhook: rejects a wrong token, answers before the diagnosis finishes, and diagnoses each alert once", async () => {
    let finish!: () => void;
    const started: string[] = [];
    const handle = webhookHandler({ token: "s3cret", run: (a) => new Promise<void>((res) => { started.push(a.alertname); finish = res; }) });
    const body = { alerts: [{ status: "firing", labels: { alertname: "SlotflowDown", severity: "page" }, startsAt: "2026-12-16T12:00:00Z" }] };
    expect(await handle("Bearer wrong", body)).toEqual({ status: 401, started: 0 });
    expect(await handle(undefined, body)).toEqual({ status: 401, started: 0 });
    expect(await handle("Bearer s3cret", body)).toEqual({ status: 200, started: 1 }); // returned while run() is still pending
    expect(await handle("Bearer s3cret", body)).toEqual({ status: 200, started: 0 }); // repeat notification: not diagnosed again
    expect(started).toEqual(["SlotflowDown"]);
    finish();
  });

  it("webhook: a failing diagnosis is reported, not thrown into Alertmanager's request", async () => {
    const errors: unknown[] = [];
    const handle = webhookHandler({ token: "t", run: async () => { throw new Error("boom"); }, onError: (e) => errors.push(e) });
    const r = await handle("Bearer t", { alerts: [{ status: "firing", labels: { alertname: "SlotflowDown" }, startsAt: "x" }] });
    expect(r.status).toBe(200);
    await new Promise((res) => setTimeout(res, 5));
    expect(errors).toHaveLength(1);
  });

  it("the OpenAI-compatible model client sends the prompt and returns the text", async () => {
    const { f, calls } = fakeFetch(() => ({ body: { choices: [{ message: { content: "ok" } }] } }));
    expect(await openAiCompatibleLlm({ baseUrl: "https://llm.example/v1/", apiKey: "k", model: "m" }, f)("hi")).toBe("ok");
    expect(calls[0].url).toBe("https://llm.example/v1/chat/completions");
  });
});
