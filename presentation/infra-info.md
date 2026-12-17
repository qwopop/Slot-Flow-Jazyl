# SlotFlow: infrastructure summary (Part 3)

For grading, not for the 7-minute talk. State on 15 December 2026. Sources: `infra/`, `docs/infra/`, `docs/load-testing/REPORT.md`.

## Platform at a glance

```mermaid
flowchart LR
    U["Users and messengers<br/>(Telegram, WhatsApp, Instagram webhooks)"] --> CF["DNS at PS.kz<br/>A records, slotflow.kz"]
    CF --> LB["Azure load balancer"]
    subgraph AKS["Azure AKS (Sweden Central), Terraform-managed"]
        T["Traefik ingress<br/>TLS (cert-manager, Let's Encrypt)<br/>rate limits, security headers"]
        subgraph PROD["namespace slotflow-prod"]
            W1["web (Next.js)<br/>HPA 2-10"] --> PB1["PgBouncer"] --> DB1[("CloudNativePG<br/>Postgres 16 + pgvector<br/>job queue")]
            K1["worker<br/>HPA 1-3"] --> PB1
        end
        subgraph DEV["namespace slotflow-dev"]
            W2["web"] --> DB2[("Postgres")]
            K2["worker"] --> DB2
        end
        O["OTel Collector -> Prometheus, Loki, Tempo<br/>Grafana (obs.slotflow.kz)"]
        AM["Alertmanager"] --> TG["Telegram: team phones<br/>+ AI On-Call packet"]
    end
    LB --> T
    T --> W1
    T --> W2
    W1 -. traces, logs, metrics .-> O
    K1 -. .-> O
    O --> AM
    ACR["Azure Container Registry"] --> AKS
    KV["Azure Key Vault"] -->|External Secrets| PROD
    GH["GitHub Actions (OIDC, no static keys)"] -->|build, Trivy, push| ACR
    GH -->|helm via az aks command invoke| AKS
    K1 --> LLM["LLM providers with fallback<br/>OpenAI, Gemini, OpenRouter, Groq"]
```

## Domain and TLS

| Host | Role |
|---|---|
| `slotflow.kz` | permanent redirect to the app |
| `app.slotflow.kz` / `api.slotflow.kz` | production (`slotflow-prod`) |
| `dev.slotflow.kz` | dev, auto-deployed on every merge to `main` |
| `obs.slotflow.kz` | Grafana |

**SSL Labs A+** for `app.slotflow.kz` on 15 Dec 2026, 15:29 UTC: TLS 1.3, HSTS, HTTP to HTTPS 308 ([`tls-proof.png`](../docs/infra/tls-proof.png)). Certificates come from cert-manager and renew automatically.

**DNS** for `slotflow.kz` at PS.kz, taken 17 Dec 2026, 23:18: A records for the apex, `app.`, `api.`, `dev.` and `obs.` all point to the cluster's ingress IP; NS at ps.kz; MX and an SPF TXT record for mail ([`dns-proof.png`](../docs/infra/dns-proof.png)). The PS.kz account name and id are masked in the image.

## What runs where

| Requirement | How | Where |
|---|---|---|
| Cluster and registry | Azure AKS + ACR, an approved equivalent of EKS + ECR (ADR 0008) | `infra/terraform/` |
| Infrastructure as code | Terraform for network, AKS, ACR, Key Vault, identities, backup storage, budget, and a Cloudflare DNS module that is written but not active yet (the zone is at PS.kz, #53); remote state in Azure storage with blob-lease locking | `infra/terraform/` |
| Kubernetes manifests | One Helm chart; `dev` and `prod` namespaces with quotas; probes on every container; HPA (web 2-10, worker 1-3); PDB `minAvailable: 1`; pre-deploy migration Job | `infra/helm/slotflow/` |
| Ingress | Traefik: host routing for app, api, dev and obs; per-IP rate limits, body size caps, HSTS, CSP, `X-Content-Type-Options`, `X-Frame-Options`, compression | chart templates |
| Database | CloudNativePG Postgres 16 + pgvector, PgBouncer pooler per environment, continuous backup with a tested point-in-time restore | `infra/k8s/platform/database/`, [`backup-restore-drill.md`](../docs/infra/backup-restore-drill.md) |
| Queue | Postgres job queue (`SKIP LOCKED`) in a separate worker, so slow LLM and CRM calls never block HTTP | `src/server/queue.ts`, `src/worker/` |
| Secrets | Key Vault synced by External Secrets; CI signs in with GitHub OIDC; no keys in git (gitleaks on the full history) | `infra/k8s/platform/secrets/` |
| Images | Multi-stage Dockerfile, non-root, `.dockerignore`; Trivy blocks critical CVEs with a fix | `Dockerfile`, `.github/workflows/` |
| CI/CD | Every merge to `main`: build, scan, push, deploy dev with `--atomic` (failed readiness rolls back), smoke check. Prod: manual start and an approval gate | `.github/workflows/deploy.yml` |

## Observability and alerts

- **OpenTelemetry:** traces follow a request from the edge through the API and the database into the job queue and out to external APIs. JSON logs carry `trace_id` with redaction ([`logging.md`](../docs/infra/logging.md)).
- **Dashboard:** RED and USE dashboard in Grafana ([`dashboards/`](../docs/infra/dashboards/)).
- **SLOs** ([`SLO.md`](../docs/infra/SLO.md)):

  | SLO | Objective |
  |---|---|
  | Availability | 99.5 %, with fast-burn and slow-burn alerts |
  | p95 latency at the edge | under 1 s |
  | Reply freshness (oldest due job) | under 2 min |
  | Worker heartbeat | under 2 min |
  | Web pods available | at least 1 |

- **Alerts:** Alertmanager sends them to the team's Telegram. The AI On-Call Responder, with read-only access, attaches a diagnosis packet: suspected cause, endpoint, recent deploy diff, suggested rollback ([`oncall-responder.md`](../docs/infra/oncall-responder.md)).

## Load testing (1K -> 100K)

The suite is k6 with weighted personas plus real headless-Chromium users, configurable by tier, ramp, hold and concurrency, with a mock-LLM switch so no provider is billed ([`docs/load-testing/`](../docs/load-testing/)).

| Tier | Requests | API p95 | Errors | LCP p95 | Bot reply p95 | Where |
|---|---|---|---|---|---|---|
| 1K | 995 | 17.1 ms | 0 % | 277 ms | 6.9 s | one 4-vCPU machine |
| 5K | 5,339 | 13.2 ms | 0 % | 242 ms | 7.6 s | one 4-vCPU machine |
| 10K | 10,799 | 13.1 ms | 0 % | 253 ms | 7.9 s | one 4-vCPU machine |
| 25K | 27,864 | 14.3 ms | 0 % | 272 ms | 11.4 s | one 4-vCPU machine |
| 1K | 2,062 | 51.8 ms | 0 % | 742 ms | | AKS dev cluster, through ingress + TLS |
| 5K | 10,927 | 55.1 ms | 0 % | 917 ms | | AKS dev cluster |
| 10K | 22,072 | 55.9 ms | 0 % | 1,050 ms | | AKS dev cluster |
| 25K | 66,784 | **45.5 s** | **27.7 %** | 1,564 ms | | AKS, generator moved to 4 GitHub runners (#344): **breaking point** |
| 50K | cancelled | | | | | AKS: the ingress (shared with prod) refused connections; prod failed 3 probes and the guard stopped the run |
| 75K-100K | **not run** | | | | | on purpose: beyond the breaking point, and they would load prod through the shared ingress |

**Findings so far:** the web and API barely slow down up to 25K, and the database peaked at 22 % of one core. **First bottleneck:** bot reply time, which grows with load because the worker ran jobs in batches, so one slow job held up the rest. **Fixed (#42, PR #236):** the worker refills each job slot as soon as its job ends (`WORKER_CONCURRENCY`, default 8). At 25K, on the same machine and the same input, bot reply p95 fell from 15.95 s to 3.91 s, while HTTP p95 and database load stayed flat. The worker HPA (1-3) is the next lever, for the cluster tiers.

**On the cluster, 25K and above (#344, #354):** the in-cluster generator could not hold 25K (evicted for memory), so k6 now runs as four synchronized shards on GitHub-hosted runners, with exact percentiles merged from the raw samples. At 25K, 27.7 % of requests failed. A per-minute monitor found the cause: **the dev Postgres instance hits its 512 MiB limit from 10K on and restarts** (137 clients reconnect at once). From 25K it restarts every few minutes. Web pods could not scale past 3 because the nodes are full (3 Pending). **Fix 2 (PR #355):** dev's database sized like prod (1536 MiB); before/after re-run pending ([REPORT.md](../docs/load-testing/REPORT.md), "Root cause").

**On the cluster (1K-10K):** p95 stays at 52-56 ms and p99 under 100 ms for 10x the load, with no failed request; browser LCP p95 is what moves first (742 ms to 1,050 ms, still "good").

**Pending (#55, #42):**
- the 10K and 25K re-run after Fix 2 (PR #355), for the before/after;
- Grafana screenshots per tier and the HPA replica counts;
- before and after numbers for each fix.

## Game day (15 December, production)

From [`postmortem-01.md`](../docs/infra/postmortem-01.md):

- **Delete one web pod:** 0 errors in 116 probes; 2 ready pods again after 6 s.
- **Delete the database primary:** the standby took over after 13 s, but the whole site returned `503` for 33 s, because every web pod's readiness probe checked the database. After the fix (#199), the same failure gave 0 failed page requests out of 83.

## Cost

Idle baseline about **$105 a month** (2 nodes, load balancer, registry, disks). The Terraform budget alert is set at $50 against Azure for Students credit ([`finops.md`](../docs/infra/finops.md), a model until the bill arrives).

## Not done yet

- **Chaos game day, remaining scenarios:** the prod scenarios are done ([`postmortem-01.md`](../docs/infra/postmortem-01.md)); the phone-alert timing and the AI-outage scenario on dev are not ([run sheet](../docs/infra/game-day-plan.md), #56).
- **Edge protection:** move the zone to Cloudflare and turn on its WAF rules (#53). Until then, the edge limits are Traefik's rate limits and body-size limit.
- **Terraform:** the `plan` preview workflow is merged (PR #215). It needs its repository variables set before the first plan can run (#44).
- **Phone alerts:** a live alert to the phones (#52).
