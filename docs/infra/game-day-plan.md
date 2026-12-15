# Chaos game day: run sheet (#56)

The script for the live drill on the Azure AKS cluster. It is a plan, not a result: nothing below has been run yet,
and every number marked *expected* is worked out from the rules and the chart, to be compared with what really
happens. The results go into `postmortem-01.md` (template at the end) and the issue.

**Who:** the deployment owner drives `kubectl` (incident commander); one person runs the stopwatch and the
screenshots; one person watches the team's Telegram chat. **When:** a quiet hour, announced in the team chat
before and after. **Where:** scenario 1 on prod (no customer impact expected); scenarios 2 and 3 on dev, because
they take the service or the AI down on purpose.

## 0. Before you start (15 minutes)

```bash
az aks get-credentials -g rg-slotflow -n aks-slotflow
for NS in slotflow-dev slotflow-prod; do kubectl -n $NS get deploy,hpa,pdb,pods -o wide; done
kubectl -n observability get alertmanagerconfig slotflow-oncall          # phone alerts are wired
kubectl -n observability get pods | grep -i oncall                     # AI On-Call Responder is running
helm -n slotflow-prod history slotflow | tail -3                       # note the revision, for rollback
```

- [ ] Prod has 2 web pods Ready and the PDB shows `minAvailable: 1`; dev web and worker are Ready.
- [ ] Grafana "SlotFlow / Overview" is open for both namespaces, time range "last 30 minutes", auto-refresh 10s.
- [ ] Telegram: send a test alert or confirm the last resolved one arrived (`sendResolved: true` in
      `infra/k8s/platform/alerting/telegram.yaml`).
- [ ] Clocks: write every time in UTC from one source (`date -u +%T`), and keep the terminal history.
- [ ] Abort rule: if prod customers see errors for more than 60 s in any scenario, stop and run that scenario's
      restore step at once.

## Read this first: the 2-minute alert target cannot be met by the current rules

#56 asks for a phone alert in under 2 minutes. The fastest page alert is `SlotflowDown`, and its own timings add
up to more than that (`infra/k8s/platform/observability/slotflow-rules.yaml`, `telegram.yaml`):

| Step | Time |
|---|---|
| kube-state-metrics sees 0 available pods (scrape interval) | up to ~30 s |
| rule evaluation (`interval: 30s`) | up to 30 s |
| `for: 2m` (pending before firing) | 120 s |
| Alertmanager `groupWait: 30s` | 30 s |
| **Expected time to the phone** | **about 2.5 to 3.5 minutes** |

`SlotflowWorkerStalled` is slower still (heartbeat older than 120 s, then `for: 3m`: about 5 to 6 minutes). Run
the scenarios as written to measure the real numbers. Lowering `for:` to make the target is a decision for the
deployment owner (it trades speed for false alarms), and it gets its own issue; do not change rules during the
drill.

## Scenario 1 (prod): a web pod dies. Expect self-healing, no alert.

Prod needs no load for this: a synthetic probe shows whether any request fails, and it touches no tenant data.

```bash
HOST=app.slotflow.kz
# terminal A: one probe per second, logs status and time
while true; do printf '%s %s\n' "$(date -u +%T)" "$(curl -s -o /dev/null -w '%{http_code} %{time_total}' https://$HOST/api/serving)"; sleep 1; done | tee s1-probe.log
# terminal B
kubectl -n slotflow-prod get pods -l app.kubernetes.io/component=web -w | tee s1-pods.log
# terminal C, at T0:
date -u +%T; kubectl -n slotflow-prod delete pod "$(kubectl -n slotflow-prod get pods -l app.kubernetes.io/component=web -o name | head -1 | cut -d/ -f2)"
```

| Measure | Expected | Actual |
|---|---|---|
| Probe errors (non-200) during the restart | 0: the second pod serves, the PDB keeps one available | |
| Time until the replacement pod is Ready (`s1-pods.log`) | well under a minute | |
| Alert in Telegram | none (`SlotflowDown` needs 0 pods for 2 minutes) | |

Restore: nothing to do; the Deployment recreates the pod. If it does not become Ready, run
*SlotflowDown* in `RUNBOOKS.md`.

## Scenario 2 (dev): the web app is down. Expect the phone alert and the AI diagnosis.

```bash
kubectl -n slotflow-dev get hpa slotflow-web                                    # min 1, max 3 (values-dev.yaml)
date -u +%T; kubectl -n slotflow-dev scale deploy/slotflow-web --replicas=0     # T0
kubectl -n slotflow-dev get deploy slotflow-web -w | tee s2-deploy.log
```

The HPA leaves a Deployment that is scaled to 0 alone (Kubernetes disables autoscaling while the target has zero
replicas), so the outage holds until the restore. If pods come back by themselves anyway, write down what brought
them back: that is a finding too.

| Measure | Expected | Actual |
|---|---|---|
| `SlotflowDown` pending in Prometheus (Alerts page) | ~30-60 s after T0 | |
| `SlotflowDown` firing | pending + 2 min | |
| Plain alert in Telegram | about 2.5 to 3.5 min after T0 (see above) | |
| AI On-Call Responder packet in Telegram, and does its suspected cause say "no available pods"? | shortly after the alert | |
| Resolved message after restore | within a few minutes of pods Ready | |

Restore (the HPA takes over again once there is one replica):

```bash
date -u +%T; kubectl -n slotflow-dev scale deploy/slotflow-web --replicas=1
kubectl -n slotflow-dev rollout status deploy/slotflow-web
curl -s https://dev.slotflow.kz/api/ready
```

## Scenario 3 (dev): every AI provider returns 503. Expect no crash; measure what customers get and whether anyone is told.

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

## Optional scenario 4 (prod, owner's decision): database primary fails over

Prod runs CloudNativePG with 2 instances, and #199 (PR #202) keeps web replicas in rotation during a failover. Only with the
owner's go-ahead: `kubectl cnpg promote` or deleting the primary pod, the probe loop from scenario 1 running,
measuring the error window and whether `SlotflowDatabaseDown` fires (it should not, if the failover is quick).

## After the drill

1. Announce the end in the team chat; check every namespace is back to the state in step 0.
2. Fill the *Actual* columns, export the Grafana panels and the Telegram messages as screenshots into
   `docs/infra/img/` (no customer data, no tokens in the shots).
3. Write `docs/infra/postmortem-01.md` from the template below, one action item per finding, each with an issue.
4. Fix in `RUNBOOKS.md` any step that was wrong or missing during the drill.

## Postmortem template (`postmortem-01.md`)

```markdown
# Postmortem 01: <the most important finding, in plain words>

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
