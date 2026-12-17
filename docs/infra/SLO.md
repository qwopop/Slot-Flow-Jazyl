# Service level objectives

Targets for the production environment (`slotflow-prod`), measured at the edge (Traefik) and in the database. Rules:
`infra/k8s/platform/observability/slotflow-rules.yaml`; dashboard: Grafana "SlotFlow / Overview (RED + USE)";
alert delivery: Telegram (`infra/k8s/platform/alerting/telegram.yaml`). Every alert links to a section of
[RUNBOOKS.md](RUNBOOKS.md).

| SLI | Objective | Window | Source | Alert |
|---|---|---|---|---|
| Availability: share of edge requests that are not 5xx | 99.5 % (error budget 0.5 %, ~3.6 h a month) | 30 days | `traefik_service_requests_total` | fast burn 14.4x over 1 h and 5 m (page), slow burn 6x over 6 h and 30 m (ticket) |
| Latency: p95 of edge request duration | < 1 s | 5 min, sustained 10 min | `traefik_service_request_duration_seconds` | `SlotflowLatencyP95High` (page) |
| Reply freshness: age of the oldest due job | < 2 min | 5 min | `cnpg_slotflow_queue_oldest_due_seconds` (jobs table) | `SlotflowQueueBacklog` (page) |
| Worker liveness: age of the worker heartbeat | < 2 min | 3 min | `cnpg_slotflow_worker_heartbeat_age_seconds` | `SlotflowWorkerStalled` (page) |
| Web up: available web pods | >= 1 | 2 min | kube-state-metrics | `SlotflowDown` (page) |

Why these numbers. The web process never waits for the language model (replies run in the worker), so a page or an
API call that takes more than a second is a fault, not a slow model. Customers in messengers expect an answer within a
minute or two; the reply job's wait is the part we control, the model's own latency comes on top. 99.5 % leaves room
for one bad deploy a month on a single-region student cluster.

## Paging delivery budget (#52)

For the web-down page, the configured detection path is:

| Stage | Budget |
|---|---:|
| Prometheus scrape interval | 30 s |
| Rule evaluation interval | 30 s |
| `SlotflowDown` pending window (`for`) | 30 s |
| Alertmanager grouping delay (`groupWait`) | 10 s |
| **Configured total before Telegram transport** | **up to ~100 s** |

This is a configuration budget, not a measured delivery guarantee. Scheduling jitter, Alertmanager queueing,
network latency and Telegram delivery are additional. The acceptance test for #52 must send a controlled
`SlotflowDown` firing alert, record the UTC time the condition becomes true and the UTC time the on-call
phone receives it, and attach the observed duration plus the resolved notification. Do not mark the phone
delivery criterion complete based only on these configuration values.

The route is configured in `infra/k8s/platform/alerting/telegram.yaml`; its `groupWait` is 10 seconds.
The web-down rule is in `infra/k8s/platform/observability/slotflow-rules.yaml` with a 30-second pending window.

The latency and capacity numbers are confirmed or corrected by the load tests (`docs/load-testing/REPORT.md`).

## Supporting alerts (ticket, not page)

`SlotflowJobsFailing` (more than 10 jobs out of retries in an hour), `SlotflowDatabaseDiskFilling` (under 15 % free),
`SlotflowPodCrashLooping` (more than 3 restarts in 15 minutes), `SlotflowDatabaseDown` (page).
