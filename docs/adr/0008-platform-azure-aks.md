# ADR 0008: Run on Azure Kubernetes Service with in-cluster Postgres, provisioned by Terraform

- Status: superseded by [ADR 0010](0010-platform-aws-eks.md) (#178)
- Date: 2026-12-11
- Issue: #44

## Context
The brief (3.1) asks for container images in a registry and a Kubernetes cluster on AWS ECR + EKS "or an approved
equivalent", provisioned as code with remote state. The team has no company card; every member has a university e-mail,
which unlocks Azure for Students: $100 of credit, no card, 12 months. The product needs Postgres 16 with pgvector, a web
deployment, a worker deployment and a small observability stack (Prometheus, Grafana, Loki, Tempo).

Options considered, monthly list prices for the smallest setup that fits the stack (2 nodes of 2 vCPU / 4 GiB):

| Option | Control plane | Nodes | Registry | Managed Postgres | Approx. total |
|---|---|---|---|---|---|
| AWS EKS + ECR + RDS | $73 | 2 x t3.medium ~ $61 | ~ $1 | db.t4g.micro ~ $12 | ~ $150, needs a card |
| **Azure AKS (Free tier) + ACR, Postgres in cluster** | **$0** | **2 x B2als v2 = $63** | **$5** | **$0 (CloudNativePG)** | **~ $95** |
| Azure AKS + Azure Database for PostgreSQL Flexible (B1ms) | $0 | $63 | $5 | ~ $15 | ~ $110 |
| Hetzner + k3s | $0 | ~ $10 | self-hosted | self-hosted | ~ $15, needs a card, no managed control plane |

Azure prices are for westeurope from the Azure Retail Prices API on 2026-12-11: B2als v2 $0.0432/h, ACR Basic
$0.1666/day, static public IP $0.005/h, Standard SSD E6 (64 GiB OS disk) $4.80/month, Blob hot LRS $0.0196/GB-month.
The Standard load balancer is the published $0.025/h for the first five rules (~ $18/month); it is the largest fixed
cost after the nodes. Breakdown and measured usage: `docs/infra/finops.md`.

## Decision
- **Cloud and cluster**: Azure for Students, AKS Free tier (no control-plane charge), one autoscaling system pool of
  `Standard_B2als_v2` (2-3 nodes), Azure CNI overlay with Cilium network policy, OIDC issuer and Workload Identity on.
- **Registry**: Azure Container Registry Basic; nodes pull with the kubelet identity (`AcrPull`), CI pushes with an
  OIDC-federated identity (`AcrPush`), so no registry password exists anywhere.
- **Database**: CloudNativePG inside the cluster, one cluster per environment (dev 1 instance, prod 2 with
  anti-affinity), PgBouncer `Pooler` in transaction mode (ADR 0007), continuous WAL archiving and daily base backups to
  Blob Storage through Workload Identity. A managed Flexible Server (which also supports pgvector) would add ~ $15 a
  month; the operator gives us failover, backups and point-in-time recovery at no extra cost, and the same manifests
  run on the local kind cluster.
- **Edge**: Cloudflare (free) proxies the domain: DNS, WAF managed rules, DDoS protection; origin TLS from cert-manager
  with Let's Encrypt, Cloudflare in "Full (strict)". Traefik is the in-cluster ingress (ingress-nginx is retired).
- **Secrets**: Azure Key Vault + External Secrets Operator through Workload Identity (#48).
- **Infrastructure as code**: Terraform in `infra/terraform` (network, cluster, registry, identities, Key Vault, backup
  storage, budget, Cloudflare DNS). Remote state in an Azure Blob container created by `infra/terraform/bootstrap`; the
  azurerm backend locks state with a blob lease. Cluster add-ons are pinned Helm releases in
  `infra/k8s/platform/install.sh`; the app is the `infra/helm/slotflow` chart.
- **Rehearsal first**: the same charts and manifests run on a local kind cluster (`infra/k8s/kind`) so deploys, chaos
  drills and load tests are exercised before any credit is spent.

## Consequences
- Running cost is ~ $95/month, so the $100 credit covers about one month of continuous running. The cluster is stopped
  (`az aks stop`) outside demos and load tests; a budget with alerts at 50/80/100% guards the credit (#53, #57).
- In-cluster Postgres makes the team responsible for its upgrades and backups; the restore drill (#50) proves the
  backups work.
- Free tier has no API server SLA. Acceptable for a course project; Standard tier is one flag (`sku_tier`).
- Azure for Students limits regions and vCPU quota; region and node size are variables.
