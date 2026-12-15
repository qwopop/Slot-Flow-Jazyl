# Postmortem 01: database failover took the whole site down for 33 seconds

**Type:** game-day finding (controlled failure on prod, not a customer incident). **Date:** 2026-12-15. **Environment:** `slotflow-prod`, public host `app.slotflow.kz`. **Status:** fixed and re-verified (#199). Blameless: this describes what the system did, not who did it.

## Summary

During game day we killed the primary PostgreSQL pod of production while probing the public site twice a second. The standby was promoted after 13 s, but for 33 s the site answered `503`, including pages that never touch the database. The cause was a design choice: the Kubernetes Service readiness probe checked the database, so when the database blinked **every** web replica became unready at once and the load balancer had nothing to send traffic to. After the fix the same failure produced **0 failed page requests out of 83**.

## Impact

Only production with no real customer traffic at the time (probe traffic only). Measured with a probe that requested `/api/ready` and the page `/en` every 0.5 s (raw files in [`chaos/`](chaos/)).

| | Before the fix | After the fix |
|---|---|---|
| Probe file | `scenario2-db-failover-before-fix.csv` | `scenario2-db-failover-after-fix.csv` |
| Page `/en` requests failed | **17 of 84** (20 %) | **0 of 83** |
| `/api/ready` non-200 | 21 of 84 | 7 of 83 (expected: this endpoint reports the database) |
| Window with errors | 20:34:01 to 20:34:34 (33 s) | none on pages |
| Slowest page response | n/a (errors) | 1.02 s |
| Standby promoted after | 13 s | not re-timed (promotion is CloudNativePG's, unchanged) |
| Both instances ready again after | 57 s | not re-timed |

## Timeline (scenario 2, local time UTC+5)

- 20:34:00 the primary pod `slotflow-db-1` is deleted.
- 20:34:01 first `503` on `/api/ready` (the pods report the database as down); pages still answer `200`.
- 20:34:12 first `503` on pages: both web pods failed the readiness probe (two failures at a 5 s period) and left the Service.
- 20:34:13 CloudNativePG promotes `slotflow-db-2` (13 s after the kill).
- 20:34:34 last `503`: the pods pass readiness again and rejoin.
- 20:34:57 both database instances are ready (57 s after the kill).

Cluster events confirm the readiness failures on both web pods and the worker (`Readiness probe failed: HTTP probe failed with statuscode: 503`) and a `Multi-Attach error` while the old primary's disks moved to another node, which is the likely reason the replacement instance took 57 s (not isolated further).

## Root cause

`infra/helm/slotflow/templates/web-deployment.yaml` used `/api/ready` as the readiness probe. That endpoint pings the database (right for a deploy smoke test and for alerts). Using it for the Service meant a shared dependency decided whether **all** replicas were in rotation. Liveness was already correct (it checks nothing external, so pods were not restarted).

## What went well

- Scenario 1 (delete one web pod, 2 replicas behind a PodDisruptionBudget): **0 errors in 116 probes**, slowest response 0.53 s, 2 ready pods again after 6 s ([`scenario1-kill-web-pod.csv`](chaos/scenario1-kill-web-pod.csv)).
- CloudNativePG promoted the standby on its own and rebuilt the second instance without a human.
- Liveness did not restart healthy pods.

## Fix

Pull request for #199: the Service probe is now `GET /api/serving`, which fails only while the process is draining and never touches the database. `/api/ready` keeps the database check for the deploy smoke test, alerts and the on-call responder. Tests first (`tests/lifecycle.test.ts`), contract bumped to OpenAPI 1.1.0. Pages that need the database fail on their own during a failover; the rest of the site keeps serving.

## What is not proven yet

These stay unknown until measured; nothing here is invented.

- **Phone alert in under 2 minutes:** the Alertmanager to Telegram route exists in the repo (`infra/k8s/platform/alerting/telegram.yaml`) but no bot token or chat id has been configured on the cluster, so no alert has reached a phone. Tracked in #52.
- **AI On-Call Responder packet attached to an alert:** not exercised on prod for the same reason. See `docs/infra/oncall-responder.md`.
- **Full Slotflow alert rules during scenario 2:** not captured; Alertmanager state was not recorded during the run.

## Action items

| Item | Issue | State |
|---|---|---|
| Stop tying all replicas to the database in the readiness probe | #199 | done and re-verified |
| Deliver Slotflow alerts to the team's phones and re-run scenario 2 to time the alert | #52 | open (needs a Telegram bot token and chat id) |
| Attach the on-call packet to a real alert | #56 | open |
| A runbook entry for "kubectl times out": the AKS API only accepts the registered admin IPs, so a changed public IP looks like an outage; fall back to `az aks command invoke` | #56 | open |
| Make the page tolerate the database being briefly down (cached landing, friendly error) | not filed | idea, would raise availability of data-backed pages |
