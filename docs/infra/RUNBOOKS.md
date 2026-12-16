# Runbooks

One section per alert (the alert's `runbook` link points here), then routine procedures. Commands assume
`kubectl` points at the cluster and `NS=slotflow-prod` (or `slotflow-dev`).

## Alerts

### SlotflowDown
No web pod is available.
1. `kubectl -n $NS get pods -l app.kubernetes.io/component=web` and `kubectl -n $NS describe pod <pod>`: look at events
   (image pull, OOMKilled, failed probes).
2. Readiness fails but liveness passes: the database is unreachable from the pod. Go to *SlotflowDatabaseDown*.
3. Crash after a deploy: roll back (*Roll back a release* below), then investigate on dev.
4. Pending pods: the node pool is full. `kubectl describe pod` shows `Insufficient cpu/memory`; the cluster autoscaler
   adds a node within a few minutes, or raise `node_max` in Terraform.

### SlotflowErrorBudgetBurn
Fast burn (page) or slow burn (ticket) on the 5xx ratio.
1. Grafana "SlotFlow / Overview": which status codes and since when. Did a deploy just happen?
   `helm -n $NS history slotflow`.
2. Loki: `{k8s_namespace_name="$NS"} | json | level="error"`; open the `trace_id` of an error in Tempo to see which
   step failed (database, external API, code).
3. A deploy caused it: roll back. An external API (LLM provider, Telegram) caused it: the circuit breaker and model
   fallback should contain it; check `/api/health` and the provider status page.

### SlotflowLatencyP95High
1. Is it load (requests per second panel) or one slow route? Tempo: search `duration > 1s` for the service
   `slotflow-web`; the slowest span is usually a `db` span.
2. Database: `kubectl -n $NS exec -it slotflow-db-1 -- psql -U postgres slotflow -c "SELECT query, mean_exec_time,
   calls FROM pg_stat_statements ORDER BY mean_exec_time DESC LIMIT 10"`.
3. CPU throttled or saturated web pods: the HPA should already be scaling; check
   `kubectl -n $NS get hpa` and node capacity.

### SlotflowQueueBacklog
Customers are waiting for replies.
1. Worker alive? See *SlotflowWorkerStalled*.
2. Worker alive but slow: `kubectl -n $NS logs deploy/slotflow-worker --since=10m | grep -i error`; usually the LLM
   provider is slow or rate-limited. The fallback chain switches providers; if every provider is down for long,
   pause all AI replies with the kill switch (*Pause all AI replies (kill switch)* below).
3. Scale out: `kubectl -n $NS scale deploy/slotflow-worker --replicas=3` (jobs are claimed with `SKIP LOCKED`, so
   several workers never take the same job).

### SlotflowWorkerStalled
1. `kubectl -n $NS get pods -l app.kubernetes.io/component=worker`. The liveness probe restarts a worker whose loop is
   stuck for more than 2 minutes; repeated restarts mean a crash at startup: read the previous logs with
   `kubectl logs --previous`.
2. Worker running but no heartbeat: it cannot reach the database. Go to *SlotflowDatabaseDown*.

### SlotflowJobsFailing
Jobs that used all retries are kept with `status='failed'` and `last_error`:
`SELECT type, left(last_error, 120), count(*) FROM jobs WHERE status='failed' AND created_at > now() - interval '1 hour' GROUP BY 1, 2 ORDER BY 3 DESC;`
Usually an integration's credentials expired (amoCRM, Bitrix24, Google Sheets); the error is also stored on the
integration (`last_error`) and shown on its settings page, where the owner reconnects it.

### SlotflowDatabaseDown
1. `kubectl -n $NS get cluster slotflow-db` (CloudNativePG): phase, primary, ready instances.
2. Primary pod lost: CNPG promotes the replica automatically in prod (2 instances). Dev has one instance and waits for
   the pod to come back.
3. Pooler: `kubectl -n $NS get pods -l cnpg.io/poolerName=slotflow-db-pooler-rw`. The app connects through it; the
   migration Job connects to `slotflow-db-rw` directly.
4. Data loss or corruption: restore from backup, see `docs/infra/backup-restore-drill.md`.

### SlotflowDatabaseDiskFilling
1. What grows: `SELECT relname, pg_size_pretty(pg_total_relation_size(relid)) FROM pg_statio_user_tables ORDER BY
   pg_total_relation_size(relid) DESC LIMIT 10;` (usually `messages`, `jobs`, `knowledge_chunks`).
2. Old jobs: the worker's maintenance job deletes done jobs after 3 days and failed jobs after 30 days.
3. Grow the volume: raise `storage.size` in `infra/k8s/platform/database/prod.yaml` and apply (CNPG resizes online
   where the storage class allows expansion, as Azure managed disks do).

### SlotflowPodCrashLooping
`kubectl -n $NS logs <pod> --previous`. OOMKilled: raise the memory limit in the chart values and redeploy. Config
error after a secret change: compare the Secret's keys with `.env.example`.

## Procedures

### Roll back a release
`helm -n $NS history slotflow` then `helm -n $NS rollback slotflow <revision> --wait`. Migrations are forward-only and
additive, so the previous app version keeps working against the newer schema. CI rolls back automatically when the new
pods don't become ready in time (`helm upgrade --atomic`, #47). The smoke test after it only fails the run (`curl --fail` on
`/api/ready`, #240); it doesn't roll back.

### Deploy fails with "another operation is in progress" or `null` (#240)
The Helm step runs inside `az aks command invoke`, which returns no result after about 5 minutes. The job then fails with
`null`, or with the error that replaced it, while Helm may still be upgrading or rolling back in the cluster. A run started
during that time fails with `UPGRADE FAILED: another operation (install/upgrade/rollback) is in progress`.
1. Find out why the pods didn't get ready, for example the database: `curl https://<host>/api/ready` shows `"database":"down"`.
   Then follow [SlotflowDatabaseDown](#slotflowdatabasedown) first. Re-running the deploy won't help while the cause stays.
2. `helm -n $NS history slotflow`. If the last entry is `pending-upgrade` or `pending-rollback` for more than 5 minutes, clear it:
   `helm -n $NS rollback slotflow <last deployed revision> --wait`.
3. Re-run **Deploy** (workflow_dispatch, target `dev`).

### Issue an agency white-label pilot code (#216)

A pilot agency gets a link `https://app.slotflow.kz/<lang>/create?agency=<code>`; bots created from it show no SlotFlow branding.

1. Make a code: `openssl rand -base64 18 | tr '+/' '-_'` (at least 8 characters; one per agency, so it can be withdrawn alone).
2. Add it to `AGENCY_PILOT_CODES` (comma-separated) in Key Vault: `az keyvault secret set --vault-name <vault> --name prod-AGENCY-PILOT-CODES --value "<code1>,<code2>"`. Force the ExternalSecret to sync and restart web, as for any secret below.
3. Send the agency its link privately. Never post a code in an issue, PR or chat.
4. To withdraw: remove the code and resync. Bots already created keep `hide_branding`; to turn it off for one bot: `UPDATE projects SET hide_branding = false WHERE id = '<project id>';`.

An existing bot can be switched to white-label the same way (`SET hide_branding = true`), for an agency that made bots before getting its link.

### Rotate a secret
Secrets live in Azure Key Vault (`<env>-<NAME-WITH-DASHES>`); External Secrets refreshes the Kubernetes Secret hourly.
1. `az keyvault secret set --vault-name <kv> --name prod-OPENAI-API-KEY --value <new>` (bot tokens, LLM keys and
   webhook secrets the same way).
2. Force the sync and restart: `kubectl -n $NS annotate externalsecret slotflow-secrets force-sync=$(date +%s) --overwrite`
   then `kubectl -n $NS rollout restart deploy/slotflow-web deploy/slotflow-worker`.
3. Revoke the old value at the provider.

**`ENCRYPTION_KEY` is not rotated this way.** It encrypts channel credentials stored in the database; a new key makes
them unreadable. If it leaks: put the product in maintenance, ask owners to reconnect their channels (which stores the
credentials again under a new key), then switch the key. The ExternalSecret keeps the Kubernetes Secret even if it is
deleted (`deletionPolicy: Retain`), and Key Vault has purge protection.

### Pause all AI replies (kill switch)
For when every LLM provider is down or misbehaving (wrong or unsafe answers, runaway cost). It stops every AI reply for
every tenant in that environment, so on prod the on-call person decides with the product owner. While it is on,
customers' messages are still stored and shown in the owners' Dialogs, but nobody gets a reply and the website chat
answers 503. Nothing catches up later: a customer is answered (for everything they sent) only when they write again,
so owners may want to answer waiting customers by hand.

Set it in Key Vault, like any secret (*Rotate a secret* above). Do **not** use `helm upgrade --set` or
`kubectl set env`: every deploy runs `helm upgrade` with the values files only, so the next deploy silently turns the
switch off again. The Key Vault value survives deploys, and `env.killSwitch` accepts `true` or `1`.

```bash
KV=$(az keyvault list -g rg-slotflow --query "[0].name" -o tsv)    # the vault from infra/terraform/secrets.tf
ENV=prod                                                          # or dev; NS=slotflow-$ENV
az keyvault secret set --vault-name "$KV" --name "$ENV-AI-KILL-SWITCH" --value true
kubectl -n $NS annotate externalsecret slotflow-secrets force-sync=$(date +%s) --overwrite
kubectl -n $NS get secret slotflow-secrets -o jsonpath='{.data.AI_KILL_SWITCH}' | base64 -d; echo   # true
kubectl -n $NS rollout restart deploy/slotflow-web deploy/slotflow-worker   # the value is read at process start
kubectl -n $NS rollout status deploy/slotflow-worker
kubectl -n $NS exec deploy/slotflow-worker -- printenv AI_KILL_SWITCH        # true
kubectl -n $NS exec deploy/slotflow-web -- printenv AI_KILL_SWITCH           # true
```

Check from outside: any owner's `GET /api/admin/project` (with their admin token) returns `"kill_switch": true`.

To turn it off, set the value to `false` and repeat the sync and restart. Do not delete the secret: Key Vault keeps
deleted names in soft delete for 30 days with purge protection on, so `secret set` on that name fails until it is
recovered (`az keyvault secret recover`).

### Stop and start the Azure cluster (save credit)
`az aks stop -g rg-slotflow -n aks-slotflow` stops all nodes (no compute charges; disks and the public IP still
cost a little). `az aks start ...` brings it back in about 5 minutes with the same state.

### kubectl times out but the site is up
The AKS API server only accepts the registered admin IPs (`infra/README.md`, `admin_ip_ranges`), so a changed public
IP (new network, ISP, VPN) looks exactly like a dead cluster: `Unable to connect to the server: dial tcp ...:443: i/o timeout`.
Check first: `curl https://app.slotflow.kz/api/ready` (site fine means the cluster is fine) and
`az aks show -g rg-slotflow -n aks-slotflow --query apiServerAccessProfile.authorizedIpRanges`. Do not open the API to the
world. Either add your new IP through Terraform (`admin_ip_ranges` in `terraform.tfvars`, then `terraform apply`) or run
single commands without touching the allow-list: `az aks command invoke -g rg-slotflow -n aks-slotflow --command "kubectl get pods -n slotflow-prod"`
(a pod inside the cluster, started over the Azure Resource Manager API; this is also how CI deploys).

### Rehearse locally
`kind create cluster --config infra/k8s/kind/cluster.yaml`, `infra/k8s/platform/install.sh kind`, load the images and
install the chart with `infra/k8s/kind/values-kind.yaml` (see `infra/README.md`).
