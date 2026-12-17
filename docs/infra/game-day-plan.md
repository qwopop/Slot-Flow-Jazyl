# Chaos game day: the runs still to do (#56)

The first game day already ran on prod on 2026-12-15; its results are in [`postmortem-01.md`](postmortem-01.md):
deleting a web pod cost 0 of 116 probes, and a database failover took the site down for 33 s until the readiness
probe was fixed (#199, 0 of 83 after the fix). This sheet covers what that run could not prove yet:

- **Scenario 3: the phone alert and the AI On-Call packet**, which need the Telegram bot configured first (#52).
- **Scenario 4: every AI provider returns 503**, not tried yet.

It is a plan, not a result: every number marked *expected* is worked out from the rules and the code, to be compared
with what really happens. The results go into `postmortem-02.md` (template at the end) and the issue.

**Who:** the deployment owner drives `kubectl`; one person runs the stopwatch and the screenshots; one person watches
the team's Telegram chat. **When:** a quiet hour, announced in the team chat before and after. **Where:** dev, because
both scenarios take the service or the AI down on purpose.

## 0. Before you start (15 minutes)

```bash
az aks get-credentials -g rg-slotflow -n aks-slotflow   # if kubectl then times out, see RUNBOOKS.md "kubectl times out but the site is up"
kubectl -n slotflow-dev get deploy,hpa,pods -o wide
kubectl -n observability get alertmanagerconfig slotflow-oncall          # phone alerts are wired (#52)
kubectl -n observability get secret alertmanager-telegram               # the bot token exists (#52)
kubectl -n observability get pods | grep -i oncall                     # AI On-Call Responder is running
```

- [ ] #52 is done: the bot token Secret and `TELEGRAM_ALERT_CHAT_ID` are set. Without them scenario 3 can only time
      the alert in Prometheus/Alertmanager, not on a phone; say so in the results.
- [ ] Dev web and worker are Ready.
- [ ] Grafana "SlotFlow / Overview" is open for `slotflow-dev`, time range "last 30 minutes", auto-refresh 10s.
- [ ] Telegram: send a test alert or confirm the last resolved one arrived (`sendResolved: true` in
      `infra/k8s/platform/alerting/telegram.yaml`).
- [ ] Clocks: write every time in UTC from one source (`date -u +%T`), and keep the terminal history.
- [ ] Abort rule: if anything outside `slotflow-dev` shows errors, stop and run the scenario's restore step at once.

## Read this first: configured alert timing and the two-minute target

The `SlotflowDown` path is configured for an approximately 100-second budget before Telegram transport. This is
not a measured phone-delivery guarantee: scheduling jitter, Alertmanager queueing, network latency and Telegram
delivery are additional. The values below must stay aligned with `infra/k8s/platform/values/kube-prometheus-stack.yaml`,
`infra/k8s/platform/observability/slotflow-rules.yaml` and `infra/k8s/platform/alerting/telegram.yaml`:

| Step | Configured budget |
|---|---:|
| Prometheus scrape interval | 30 s |
| Prometheus rule evaluation interval | 30 s |
| `SlotflowDown` pending window (`for`) | 30 s |
| Alertmanager `groupWait` | 10 s |
| **Total before Telegram transport** | **up to ~100 s** |

The remaining margin to the two-minute target is small. Record the actual UTC trigger and phone-receipt times during
the drill; do not report the target as passed until a real Telegram message is received and timed. `SlotflowWorkerStalled`
remains slower (heartbeat older than 120 s, then `for: 3m`) and is not the alert used to validate the two-minute target.

## Scenario 3 (dev): the web app is down. Expect the phone alert and the AI diagnosis.

```bash
kubectl -n slotflow-dev get hpa slotflow-web                                    # min 1, max 3 (values-dev.yaml)
date -u +%T; kubectl -n slotflow-dev scale deploy/slotflow-web --replicas=0     # T0
kubectl -n slotflow-dev get deploy slotflow-web -w | tee s3-deploy.log
```

The HPA leaves a Deployment that is scaled to 0 alone (Kubernetes disables autoscaling while the target has zero
replicas), so the outage holds until the restore. If pods come back by themselves anyway, write down what brought
them back: that is a finding too.

| Measure | Expected | Actual |
|---|---|---|
| `SlotflowDown` pending in Prometheus (Alerts page) | ~30-60 s after T0 | |
| `SlotflowDown` firing | pending + 30 s | |
| Plain alert in Telegram | about 100 s before transport, plus actual delivery latency; record UTC receipt time | |
| AI On-Call Responder packet in Telegram, and does its suspected cause say "no available pods"? | shortly after the alert | |
| Resolved message after restore | within a few minutes of pods Ready | |

Restore (the HPA takes over again once there is one replica):

```bash
date -u +%T; kubectl -n slotflow-dev scale deploy/slotflow-web --replicas=1
kubectl -n slotflow-dev rollout status deploy/slotflow-web
curl -s https://dev.slotflow.kz/api/ready
```

## Scenario 4 (dev): every AI provider returns 503. Expect no crash; measure what customers get and whether anyone is told.

What the code does (read before the drill): `chatWithFallback` tries every configured model and throws when all
fail; the reply job then retries 5, 10, 20, 40 s (5 attempts, `src/server/queue.ts`) and is marked `failed`. The
customer gets **no reply and no apology**, and the only alert is `SlotflowJobsFailing` (ticket severity, more than
10 failed jobs in the last hour, `for: 10m`). **Expected: no page within 2 minutes, and possibly no alert at all
at drill traffic.** This scenario is the one most likely to produce a real finding.

```bash
# a stand-in provider that always answers 503 (check the flags first: docker run --rm hashicorp/http-echo:1.0 -h)
kubectl -n slotflow-dev run llm-503 --image=hashicorp/http-echo:1.0 --port=5678 -- -listen=:5678 -status-code=503 -text=down
kubectl -n slotflow-dev expose pod llm-503 --port=80 --target-port=5678
kubectl -n slotflow-dev exec deploy/slotflow-worker -- printenv | grep -E '^(OPENAI|GEMINI|OPENROUTER|GROQ)_(API_KEY|BASE_URL)=' | sed 's/=.*/=…/'   # which providers are configured
# point every configured provider at it (temporary on purpose: the next deploy or the restore undoes it)
date -u +%T; kubectl -n slotflow-dev set env deploy/slotflow-worker deploy/slotflow-web \
  OPENAI_BASE_URL=http://llm-503/v1 GEMINI_BASE_URL=http://llm-503/v1 OPENROUTER_BASE_URL=http://llm-503/v1 GROQ_BASE_URL=http://llm-503/v1   # T0
kubectl -n slotflow-dev rollout status deploy/slotflow-worker
```

Check the stub with `kubectl -n slotflow-dev exec deploy/slotflow-worker -- wget -qSO- http://llm-503/v1 2>&1 | head -1`
(expect `503`). Then, from a test bot on dev, send 12 or more messages from different test chats (the website chat on
a dev bot is enough) so the failed-job count can pass 10.

| Measure | Expected | Actual |
|---|---|---|
| Web and widget stay up (no 5xx on the page, the message is accepted) | yes | |
| Worker logs `llm_model_failed_trying_next` for each model | yes | |
| What the test customer sees | no reply | |
| Jobs end as `failed` (`SELECT status, count(*) FROM jobs WHERE type='reply' AND created_at > now()-interval '30 min' GROUP BY 1;`) | after ~75 s each | |
| `SlotflowJobsFailing` in Telegram | only if more than 10 fail, then about 10.5 min later; ticket, not page | |
| Grafana shows the failures (which panel?) | | |

Restore:

```bash
kubectl -n slotflow-dev rollout undo deploy/slotflow-worker && kubectl -n slotflow-dev rollout undo deploy/slotflow-web
kubectl -n slotflow-dev delete pod,svc llm-503
```

Messages that failed are not answered again by themselves (`RUNBOOKS.md`, *Pause all AI replies*, explains the same
for the kill switch); answer the test chats by hand or ignore them.

## After the drill

1. Announce the end in the team chat; check every namespace is back to the state in step 0.
2. Fill the *Actual* columns, export the Grafana panels and the Telegram messages as screenshots into
   `docs/infra/img/` (no customer data, no tokens in the shots).
3. Write `docs/infra/postmortem-02.md` from the template below, one action item per finding, each with an issue.
4. Fix in `RUNBOOKS.md` any step that was wrong or missing during the drill.

## Postmortem template (`postmortem-02.md`, same shape as `postmortem-01.md`)

```markdown
# Postmortem 02: <the most important finding, in plain words>

Blameless. Game day on <date>, #56. Author: <name>.

## Summary
What was broken on purpose, what happened, what we learned (three sentences).

## Timeline (UTC)
| Time | Event |
|---|---|

## Impact (if it had been real)
Who would have noticed, for how long, what was lost.

## What went well
## What went wrong, and the root cause
## Action items
| Action | Owner | Issue |
|---|---|---|
```
