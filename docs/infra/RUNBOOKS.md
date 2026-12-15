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
   `AI_KILL_SWITCH=true` stops all AI replies until it is removed.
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
   where the storage class allows expansion, as the gp3 class on EKS does).

### SlotflowPodCrashLooping
`kubectl -n $NS logs <pod> --previous`. OOMKilled: raise the memory limit in the chart values and redeploy. Config
error after a secret change: compare the Secret's keys with `.env.example`.

## Procedures

### Roll back a release
`helm -n $NS history slotflow` then `helm -n $NS rollback slotflow <revision> --wait`. Migrations are forward-only and
additive, so the previous app version keeps working against the newer schema. CI rolls back automatically when the
post-deploy smoke test fails (#47).

### Rotate a secret
Secrets live in AWS Secrets Manager, one JSON secret per environment (`slotflow/dev`, `slotflow/prod`); External
Secrets refreshes the Kubernetes Secret hourly.
1. Read the JSON (`aws secretsmanager get-secret-value --secret-id slotflow/prod --query SecretString --output text >
   prod.json`), change the one key, write it back (`aws secretsmanager put-secret-value --secret-id slotflow/prod
   --secret-string file://prod.json`), then delete `prod.json`. Bot tokens, LLM keys and webhook secrets the same way.
2. Force the sync and restart: `kubectl -n $NS annotate externalsecret slotflow-secrets force-sync=$(date +%s) --overwrite`
   then `kubectl -n $NS rollout restart deploy/slotflow-web deploy/slotflow-worker`.
3. Revoke the old value at the provider.

**`ENCRYPTION_KEY` is not rotated this way.** It encrypts channel credentials stored in the database; a new key makes
them unreadable. If it leaks: put the product in maintenance, ask owners to reconnect their channels (which stores the
credentials again under a new key), then switch the key. The ExternalSecret keeps the Kubernetes Secret even if it is
deleted (`deletionPolicy: Retain`), and Secrets Manager keeps a deleted secret for a 30-day recovery window.

### Scale the EKS nodes to zero (save money)
EKS has no "stop": the control plane ($0.10/h), NAT gateway and load balancer keep billing while the cluster exists.
To cut node cost outside demos: `aws eks update-nodegroup-config --cluster-name slotflow-eks --nodegroup-name <name>
--scaling-config minSize=0,maxSize=3,desiredSize=0` (name: `aws eks list-nodegroups --cluster-name slotflow-eks`);
set `desiredSize=2,minSize=2` to bring it back in about 5 minutes. Volumes and data stay. To stop all charges,
`terraform destroy` (back up first; see backup-restore-drill.md).

### Rehearse locally
`kind create cluster --config infra/k8s/kind/cluster.yaml`, `infra/k8s/platform/install.sh kind`, load the images and
install the chart with `infra/k8s/kind/values-kind.yaml` (see `infra/README.md`).
