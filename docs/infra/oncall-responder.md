# AI On-Call Responder

Issue #63 (requirements 2.4 and 3.5). Every production page alert arrives on the team's phone twice: first the plain Alertmanager message, then a diagnosis packet from the responder.

```
Prometheus rule -> Alertmanager -> Telegram (plain alert, < 2 min)
                              \-> webhook -> responder -> reads metrics, logs, traces, commits -> Telegram (diagnosis)
```

## What the packet contains

Suspected root cause, affected endpoint, the recent commits with the diff of the latest one (file names and counts, patch excerpts redacted), the metrics that matter (5xx ratio, p95, request rate, oldest due job, worker heartbeat, available web pods), failing trace ids and a recommended rollback or fix. If a source could not be read (Loki down, GitHub rate limited) the packet says so under "Not readable" instead of guessing.

How the cause is chosen:
- **Rules** (always available): an alert that is sensitive to deploys (down, error budget, latency, worker stalled, crash looping, failing jobs) that started within an hour after a commit on `main` blames that commit and recommends `helm -n <namespace> rollback <release>`; otherwise the most frequent error in the last 15 minutes of error logs, or "load or an external dependency" when there is nothing; the fix text comes from the alert's runbook.
- **Model** (optional): with `ONCALL_LLM_BASE_URL`, `ONCALL_LLM_API_KEY` and `ONCALL_LLM_MODEL` (any OpenAI-compatible endpoint) the redacted evidence is sent to the model with the instruction to use only the evidence and to say "low confidence" otherwise. A failed, malformed or incomplete answer falls back to the rules.

## Why it is read-only

`orchestrator/oncall.ts` reaches the outside world through one class, `ReadOnly`, which only has a `get` method: the Prometheus, Loki and Tempo query APIs and the GitHub commits API. There is no `kubectl`, no Kubernetes service account token (`automountServiceAccountToken: false`), no database credentials and no write token (the GitHub token is fine-grained, Contents read-only). `tests/oncall.test.ts` asserts that every request made while collecting evidence is a GET, that the token goes only to GitHub, and that the class has no other method. The rollback is a command in the message for a human to run.

Privacy: emails, phone numbers, bearer tokens, API keys and long hex strings are redacted from logs and diffs before they reach a model or a phone (tested).

## Run it

```bash
npm run oncall -- diagnose --alert SlotflowDown --namespace slotflow-dev            # prints the packet
npm run oncall -- diagnose --alert SlotflowDown --namespace slotflow-dev --send     # also sends it to the team chat
npm run oncall -- serve                                                            # webhook receiver on :8082
```

Settings and the Secret to create are listed at the top of `infra/k8s/platform/alerting/oncall-responder.yaml` and in `orchestrator/oncall-cli.ts`. In the cluster it runs the worker image (`node dist/oncall.mjs serve`, bundled by `npm run build:worker`); `install.sh` applies the manifest when `ONCALL_IMAGE` is set. The Alertmanager route has `continue: true` and `groupWait: 0s`, so the plain alert is not delayed and the diagnosis starts at once; the webhook answers before the diagnosis finishes, and an alert is diagnosed once.

## Status

Built and tested against fakes (`tests/oncall.test.ts`, 13 tests); the bundle starts and rejects a missing or wrong token. Not yet shown on a live cluster: that is the chaos game day (#56), where a real alert produces a real packet and the time to the phone is measured.
