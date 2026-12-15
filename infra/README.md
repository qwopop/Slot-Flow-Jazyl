# Infrastructure

Platform decision: [ADR 0010](../docs/adr/0010-platform-aws-eks.md) (AWS EKS + ECR, Postgres in the cluster through
CloudNativePG, Cloudflare at the edge; replaces the Azure plan of ADR 0008). Everything here runs first on a local kind cluster with the same charts.

| Path | What |
|---|---|
| `terraform/bootstrap` | one-time S3 bucket for Terraform state (S3 lock file) |
| `terraform/` | VPC, EKS, ECR, Secrets Manager, IAM roles (IRSA + GitHub OIDC), backup bucket, budget, Cloudflare DNS |
| `k8s/platform/install.sh` | cluster add-ons as pinned Helm releases: metrics-server (kind), cert-manager, Traefik, CloudNativePG, kube-prometheus-stack, Loki, Tempo, OTel Collector + node agent, External Secrets |
| `k8s/platform/namespaces.yaml` | `slotflow-dev` / `slotflow-prod` with quotas and default limits |
| `k8s/platform/database/` | one CloudNativePG cluster + PgBouncer pooler per environment, queue metrics |
| `k8s/platform/observability/` | SLO recording rules and alerts, Grafana dashboard |
| `k8s/platform/alerting/` | Alertmanager -> Telegram |
| `k8s/platform/secrets/` | Secrets Manager -> Kubernetes Secret through External Secrets (AWS) |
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

## AWS from the browser: CloudShell + GitHub Actions (recommended)

No tools to install, and no AWS keys anywhere (#181).

1. **AWS CloudShell** (terminal icon at the bottom of the AWS console, already logged in as you), once:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/qwopop/Slot-Flow-Jazyl/main/infra/aws/bootstrap-github.sh | bash
   ```
   It creates the GitHub OIDC provider, the Terraform state bucket, and two roles that only this repository's GitHub
   environments can use: `slotflow-github-infra-plan` (read-only) and `slotflow-github-infra` (administrator). It is
   safe to run again. Delete the roles to revoke GitHub's access.
2. **GitHub settings**:
   - Environments: `infrastructure` with yourself as a required reviewer and deployments limited to `main`;
     `infrastructure-plan` limited to `main`; `production` with yourself as a required reviewer.
   - Variables: `AWS_ACCOUNT_ID` (printed by the script), optionally `AWS_REGION` (default `eu-central-1`) and
     `ALERT_EMAILS` (e.g. `["you@example.com"]` for budget alerts).
3. **Actions -> Infrastructure -> Run workflow.** The plan appears in the run summary; nothing changes until you
   approve the `infrastructure` environment. The approved run applies exactly that plan (about 20 minutes), installs
   the cluster platform and generates `ENCRYPTION_KEY` for dev and prod in Secrets Manager (never replacing a stored
   one). Its summary lists the next values.
4. Set the variable `AWS_DEPLOY_ROLE_ARN` from that summary: from then on every merge to `main` deploys.
5. **Domain**: once it is on Cloudflare, set the variables `DOMAIN` and `CLOUDFLARE_ZONE_ID` and the secret
   `CLOUDFLARE_API_TOKEN`, then run Infrastructure again: it finds the load balancer itself and creates the DNS
   records. Add `OPENAI_API_KEY` (or another LLM key) and bot tokens to the `slotflow/prod` secret in Secrets Manager.

Without a domain the app is deployed but has no public address: Let's Encrypt cannot issue a certificate for the
load balancer's `amazonaws.com` name.

## AWS from your own machine

Needs the AWS CLI (logged in as an admin of the account), `terraform` >= 1.10, `kubectl`, `helm`, `envsubst`.
Everything below runs once; after that every merge to `main` deploys itself (next section).

1. **Account and budget.** Create an AWS account, then an IAM user or SSO login for yourself; `aws configure` (or
   `aws sso login`).
2. **Domain.** Buy the domain (e.g. a `.kz` from a registrar, #43), add it to a free Cloudflare account and switch the
   registrar's name servers to Cloudflare's. Create a Cloudflare API token with "Zone DNS: Edit" and "Zone Settings:
   Edit" on that zone.
3. **Infrastructure** (about 20 minutes):
   ```bash
   cd infra/terraform/bootstrap && terraform init && terraform apply           # state bucket, once
   terraform output -raw backend_config > ../backend.hcl && cd ..
   cp terraform.tfvars.example terraform.tfvars                                 # set alert_emails (+ domain later)
   terraform init -backend-config=backend.hcl && terraform apply
   aws eks update-kubeconfig --name $(terraform output -raw cluster_name) --region $(terraform output -raw region)
   ```
4. **Platform** (Traefik, cert-manager, CloudNativePG, observability, External Secrets):
   ```bash
   export AWS_REGION=$(terraform -chdir=infra/terraform output -raw region)
   export ESO_ROLE_ARN=$(terraform -chdir=infra/terraform output -raw external_secrets_role_arn)
   export BACKUP_BUCKET=$(terraform -chdir=infra/terraform output -raw backup_bucket)
   export DB_BACKUP_ROLE_ARN=$(terraform -chdir=infra/terraform output -raw db_backup_role_arn)
   infra/k8s/platform/install.sh aws
   ```
5. **Secrets.** Write each environment's secret env vars as JSON (at least `ENCRYPTION_KEY`; add `OPENAI_API_KEY` or
   another LLM key, bot tokens, `NOTIFY_BOT_WEBHOOK_SECRET`, ...), store it, and delete the file:
   ```bash
   echo "{\"ENCRYPTION_KEY\":\"$(openssl rand -hex 32)\"}" > prod.json   # add the other keys
   aws secretsmanager put-secret-value --secret-id slotflow/prod --secret-string file://prod.json && rm prod.json
   ```
   Same for `slotflow/dev` with its own key. **Never change `ENCRYPTION_KEY` once data exists** (RUNBOOKS.md).
6. **DNS.** `kubectl -n traefik get svc traefik` shows the NLB hostname. Put it in `terraform.tfvars` as
   `ingress_hostname` with `domain`, `cloudflare_zone_id` and the token (`TF_VAR_cloudflare_api_token`), then
   `terraform apply` again: Cloudflare gets proxied records for the apex, `www`, `api` and `dev`. Update `APP_URL`,
   `hosts` in `infra/helm/slotflow/values-*.yaml` and the Grafana host in `k8s/platform/values/kube-prometheus-stack-aws.yaml`
   if the domain is not `jazyl.kz` (CI also overrides the app hosts from the `DOMAIN` variable).
7. **GitHub.** In the repository settings:
   - Actions variables: `AWS_DEPLOY_ROLE_ARN` = `terraform output -raw github_deploy_role_arn`, `DOMAIN` = your
     domain; optionally `AWS_REGION`, `EKS_CLUSTER_NAME`, `NEXT_PUBLIC_*`.
   - Environments: create `production` and add yourself as a required reviewer.
   Then run the **Deploy** workflow once by hand (Actions -> Deploy -> Run workflow) or merge to `main`.

## Continuous deployment

`.github/workflows/deploy.yml` starts when the CI workflow succeeds on `main`:

1. builds the `web` and `worker` images from that exact commit, fails on fixable critical CVEs (Trivy), pushes them to
   ECR tagged with the commit SHA;
2. `helm upgrade --atomic` into `slotflow-dev` (the chart's pre-upgrade Job runs migrations first); a failed rollout
   rolls back; then `https://dev.<domain>/api/ready` must answer 200 within two minutes or the release is rolled back;
3. waits for approval on the `production` environment, then does the same for `slotflow-prod` and `https://<domain>`.

CI holds no AWS keys: it assumes `slotflow-github-deploy` through GitHub OIDC, which only `main` and the `production`
environment may use, and its EKS access entry reaches only the two app namespaces. Until `AWS_DEPLOY_ROLE_ARN` is set
the workflow skips every job, so it is safe to merge before the account exists.
