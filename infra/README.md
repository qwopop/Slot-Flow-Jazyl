# Infrastructure

Platform decision: [ADR 0008](../docs/adr/0008-platform-azure-aks.md) (Azure AKS + ACR, Postgres in the cluster through
CloudNativePG, Cloudflare at the edge). Everything here runs first on a local kind cluster with the same charts.

| Path | What |
|---|---|
| `terraform/bootstrap` | one-time storage account for Terraform state (locking by blob lease) |
| `terraform/` | resource group, VNet, AKS, ACR, Key Vault, workload identities, backup storage, budget, Cloudflare DNS |
| `k8s/platform/install.sh` | cluster add-ons as pinned Helm releases: metrics-server (kind), cert-manager, Traefik, CloudNativePG, kube-prometheus-stack, Loki, Tempo, OTel Collector + node agent, External Secrets |
| `k8s/platform/namespaces.yaml` | `slotflow-dev` / `slotflow-prod` with quotas and default limits |
| `k8s/platform/database/` | one CloudNativePG cluster + PgBouncer pooler per environment, queue metrics |
| `k8s/platform/observability/` | SLO recording rules and alerts, Grafana dashboard |
| `k8s/platform/alerting/` | Alertmanager -> Telegram |
| `k8s/platform/secrets/` | Key Vault -> Kubernetes Secret through External Secrets (Azure) |
| `k8s/kind/` | local cluster config, values and a dev-secret helper |
| `helm/slotflow/` | the application chart: web + worker Deployments, probes, HPA, PDB, pre-deploy migration Job, Traefik routes with rate limits and security headers |

Docs: [SLO](../docs/infra/SLO.md), [runbooks](../docs/infra/RUNBOOKS.md), [logs and traces](../docs/infra/logging.md).

## Local rehearsal (kind)

Needs Docker, `kind`, `kubectl`, `helm`.

```bash
kind create cluster --config infra/k8s/kind/cluster.yaml
infra/k8s/platform/install.sh kind
infra/k8s/kind/secrets.sh slotflow-dev

docker build --target web -t slotflow-web:local .
docker build --target worker -t slotflow-worker:local .
kind load docker-image slotflow-web:local slotflow-worker:local --name slotflow

helm upgrade --install slotflow infra/helm/slotflow -n slotflow-dev \
  -f infra/helm/slotflow/values-dev.yaml -f infra/k8s/kind/values-kind.yaml --wait --atomic
curl -k --resolve app.slotflow.localhost:8443:127.0.0.1 https://app.slotflow.localhost:8443/api/ready
```

Grafana: https://obs.slotflow.localhost:8443 (`--resolve` or a hosts entry for `obs.slotflow.localhost`), user `admin`,
password `kubectl -n observability get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d`.

## Azure

Copy `terraform/terraform.tfvars.example` to `terraform.tfvars` (git-ignored) and set `admin_ip_ranges` to the public
IPs of the people who run `kubectl` or set secrets: only those reach the AKS API server, Key Vault and the backup
storage. Pods reach Key Vault and storage from the AKS subnet. Cluster access is Entra ID only (no local admin
kubeconfig), so install [`kubelogin`](https://azure.github.io/kubelogin/) once.

```bash
az login
cd infra/terraform/bootstrap && terraform init && terraform apply -var subscription_id=<id>   # once
cd .. && terraform init -backend-config=backend.hcl && terraform apply                       # backend.hcl = bootstrap output
az aks get-credentials -g rg-slotflow -n aks-slotflow && kubelogin convert-kubeconfig -l azurecli
export ESO_CLIENT_ID=$(terraform output -raw external_secrets_client_id) KEY_VAULT_URI=$(terraform output -raw key_vault_uri)
infra/k8s/platform/install.sh aks
az keyvault secret set --vault-name <kv> --name prod-ENCRYPTION-KEY --value $(openssl rand -hex 32)   # and the other keys
```

Images are pushed and the chart deployed by CI with OIDC (`terraform output github_client_id`), see #47. The API
server does not accept CI's changing IPs, so the deploy step runs `helm` through `az aks command invoke`: a pod inside
the cluster, started over the Azure Resource Manager API. CI's identity may do that and administer only the
`slotflow-dev` and `slotflow-prod` namespaces.
