# Game day 01: plan and drill sheet (#56)

**Status: planned, not run.** This file holds the plan and an empty drill sheet. Fill the sheet while the drill runs. Afterwards, write `postmortem-01.md` from it: blameless, with what actually happened. Never copy expected results into the results columns.

- **Who:** the platform lead runs the commands; a second person watches the team Telegram chat and the clock; the third watches Grafana (`https://obs.slotflow.kz`).
- **Where:** production for scenario 1 (it is the one users would notice); **dev** for scenarios 2 and 3, so no customer is affected.
- **When:** a quiet hour, announced in the team chat. Allow about 60 minutes.
- **Stop rule:** if production `/api/ready` fails for more than 5 minutes, or a customer is affected, stop and roll back (`RUNBOOKS.md#roll-back-a-release`).

## Before you start (5 minutes)

```bash
az aks command invoke -g rg-slotflow -n aks-slotflow --command "kubectl get pods -n slotflow-prod -o wide; kubectl get pdb -n slotflow-prod"
curl -s https://api.slotflow.kz/api/ready; curl -s https://dev.slotflow.kz/api/ready
```

Write the start time (UTC) in the sheet. Check that the Telegram alert chat received the last test alert.

## Scenario 1: kill a production web pod (self-healing)

Expected: the PodDisruptionBudget (`minAvailable: 1`) and the second replica keep the site up, and Kubernetes starts a new pod. No `SlotflowDown` alert, because the service never goes down. That is the point of this scenario.

```bash
# delete one web pod (the first one listed)
az aks command invoke -g rg-slotflow -n aks-slotflow --command "kubectl delete -n slotflow-prod \$(kubectl get pod -n slotflow-prod -l app.kubernetes.io/component=web -o name | head -1) --wait=false"
# in a second terminal, every second for two minutes:
for i in $(seq 120); do printf '%s %s\n' "$(date -u +%T)" "$(curl -s -o /dev/null -w '%{http_code}' https://api.slotflow.kz/api/ready)"; sleep 1; done
```

Record: the time of the kill, any non-200 seconds, when the new pod was Ready (`kubectl get pods -w`), and whether any alert fired.

## Scenario 2: the LLM provider fails (graceful degradation), on dev

Expected: replies keep coming from the next model in `FALLBACK_ORDER` (`src/server/llm/models.ts`), and the reply trace shows `fallbackFrom`.

1. Save the current value, then break the primary key in Key Vault: `az keyvault secret set --vault-name <vault> --name dev-OPENAI-API-KEY --value invalid-for-game-day`. Force-sync the ExternalSecret and restart the dev web and worker (the same steps as `RUNBOOKS.md#rotate-a-secret`).
2. Send 3 messages to a dev test bot (dashboard test chat). Record the reply time and the model shown under "Why this answer?".
3. Restore the saved key, sync, restart, and check that one reply uses the primary model again.

## Scenario 3: database connections saturated, on dev

Expected: PgBouncer (`default_pool_size: 20`, transaction mode) queues clients instead of failing. Requests slow down but don't error, and `SlotflowLatencyP95High` may fire on the phone within 2 minutes.

```bash
# 150 idle-in-transaction sessions held for 3 minutes, from inside the cluster:
az aks command invoke -g rg-slotflow -n aks-slotflow --command "kubectl run pg-hog -n slotflow-dev --rm -i --restart=Never --image=postgres:16 --env=PGPASSWORD=\$(kubectl get secret -n slotflow-dev slotflow-db-app -o jsonpath='{.data.password}' | base64 -d) -- bash -c 'for i in \$(seq 150); do psql -h slotflow-db-pooler-rw -U slotflow slotflow -c \"begin; select pg_sleep(180);\" & done; wait'"
```

Record: p95 latency in Grafana during the hold, error rate, which alert fired and when the phone received it, and the AI On-Call diagnosis message.

## Drill sheet (fill during the drill)

| Step | Planned | Time started (UTC) | What happened | Alert on phone (time) | AI On-Call diagnosis (time, one line) | Recovered at (UTC) |
|---|---|---|---|---|---|---|
| 1. Kill prod web pod | site stays up, new pod Ready | | | | | |
| 2. Primary LLM key broken (dev) | replies via fallback model | | | | | |
| 3. DB connections held (dev) | slower, no errors, latency alert | | | | | |

## After the drill

1. Restore anything changed (key, pods), and check `/api/ready` on dev and prod.
2. Write `docs/infra/postmortem-01.md` from the sheet: summary, timeline, impact, what went well, what went wrong, and action items with issues.
3. Add screenshots (Grafana panels, Telegram alerts, On-Call message) under `docs/infra/game-day-01/`.
4. Tick the criteria on #56 with links.
