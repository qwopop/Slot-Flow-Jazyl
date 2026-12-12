/**
 * AI On-Call Responder: command line and webhook server (#63).
 *
 *   npm run oncall -- serve                              Alertmanager webhook receiver on :8082 (POST /alertmanager, GET /live)
 *   npm run oncall -- diagnose --alert SlotflowDown      one test alert through the whole path; add --send to message the team chat
 *
 * Settings (environment): PROMETHEUS_URL, LOKI_URL, TEMPO_URL, GITHUB_REPO (owner/name), GITHUB_TOKEN (read-only,
 * "Contents: read" is enough), ONCALL_WEBHOOK_TOKEN (shared with Alertmanager), TELEGRAM_ALERT_BOT_TOKEN and
 * TELEGRAM_ALERT_CHAT_ID, optional ONCALL_NAMESPACE, ONCALL_RELEASE, and ONCALL_LLM_BASE_URL + ONCALL_LLM_API_KEY +
 * ONCALL_LLM_MODEL for a model (without them the diagnosis is rule-based).
 */
import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { openAiCompatibleLlm, ReadOnly, respond, telegramNotifier, webhookHandler } from "./oncall";
import type { Alert, Notifier, Sources } from "./oncall";

const env = process.env;
const need = (k: string) => {
  const v = env[k];
  if (!v) throw new Error(`set ${k}`);
  return v;
};

function sources(): Sources {
  return {
    prometheusUrl: (env.PROMETHEUS_URL ?? "http://kube-prometheus-stack-prometheus.observability.svc:9090").replace(/\/$/, ""),
    lokiUrl: (env.LOKI_URL ?? "http://loki.observability.svc:3100").replace(/\/$/, ""),
    tempoUrl: (env.TEMPO_URL ?? "http://tempo.observability.svc:3200").replace(/\/$/, ""),
    githubRepo: need("GITHUB_REPO"),
    githubToken: env.GITHUB_TOKEN,
    release: env.ONCALL_RELEASE,
  };
}

const llm = env.ONCALL_LLM_API_KEY && env.ONCALL_LLM_BASE_URL && env.ONCALL_LLM_MODEL ? openAiCompatibleLlm({ baseUrl: env.ONCALL_LLM_BASE_URL, apiKey: env.ONCALL_LLM_API_KEY, model: env.ONCALL_LLM_MODEL }) : undefined;

function notifier(send: boolean): Notifier {
  return send ? telegramNotifier(need("TELEGRAM_ALERT_BOT_TOKEN"), need("TELEGRAM_ALERT_CHAT_ID")) : { send: async (t) => console.log(t) };
}

async function main() {
  const cmd = process.argv[2];
  if (cmd === "serve") {
    const src = sources();
    const ro = new ReadOnly(fetch, src.githubToken);
    const n = notifier(true);
    const handle = webhookHandler({ token: need("ONCALL_WEBHOOK_TOKEN"), run: (alert) => respond(alert, { sources: src, ro, notifier: n, llm }), onError: (e) => console.error("oncall: diagnosis failed", (e as Error).message) });
    const port = Number(env.ONCALL_PORT ?? 8082);
    createServer((req, res) => {
      if (req.method === "GET" && req.url === "/live") return void res.writeHead(200).end("ok");
      if (req.method !== "POST" || req.url !== "/alertmanager") return void res.writeHead(404).end();
      let raw = "";
      req.on("data", (c) => {
        raw += c;
        if (raw.length > 1_000_000) req.destroy();
      });
      req.on("end", async () => {
        try {
          const r = await handle(req.headers.authorization, JSON.parse(raw));
          res.writeHead(r.status).end(JSON.stringify({ started: r.started }));
        } catch {
          res.writeHead(400).end();
        }
      });
    }).listen(port, () => console.log(`on-call responder listening on :${port}`));
    return;
  }
  if (cmd === "diagnose") {
    const { values } = parseArgs({ args: process.argv.slice(3), options: { alert: { type: "string", default: "SlotflowDown" }, namespace: { type: "string", default: env.ONCALL_NAMESPACE ?? "slotflow-prod" }, send: { type: "boolean", default: false } } });
    const src = sources();
    const alert: Alert = { alertname: values.alert!, status: "firing", severity: "page", namespace: values.namespace!, summary: "Manual test alert", startsAt: new Date().toISOString() };
    await respond(alert, { sources: src, ro: new ReadOnly(fetch, src.githubToken), notifier: notifier(!!values.send), llm });
    return;
  }
  console.log("usage: npm run oncall -- serve | diagnose [--alert SlotflowDown] [--namespace slotflow-dev] [--send]");
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
