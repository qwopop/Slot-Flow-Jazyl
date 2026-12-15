# ADR 0010: Run on AWS EKS with in-cluster Postgres, deployed on every merge

- Status: accepted
- Date: 2026-12-15
- Issue: #178 (supersedes [ADR 0008](0008-platform-azure-aks.md); CD part of #47)

## Context
ADR 0008 chose Azure AKS because Azure for Students needs no card. Nothing was ever applied there, and the owner chose
AWS for the live deployment. The brief (3.1) names AWS ECR + EKS as the reference platform. The rest of the stack
(Helm chart, CloudNativePG, Traefik, cert-manager, observability, External Secrets) is cloud-neutral and already
rehearsed on kind, so only the cloud layer changes.

## Decision
- **Cluster**: EKS (`terraform-aws-modules/eks` ~> 21.30) in eu-central-1, one managed node group of 2-3 `t3.medium`
  (AL2023) in private subnets of a 2-AZ VPC with one NAT gateway. VPC CNI prefix delegation and `maxPods: 110` so the
  platform's ~40 pods fit on two small nodes. Addons from EKS: CoreDNS, kube-proxy, VPC CNI, EBS CSI (gp3 default
  StorageClass), metrics-server, Pod Identity agent.
- **Access**: access entries only (`authentication_mode = "API"`). The public API endpoint stays open so GitHub-hosted
  runners can deploy; authentication is IAM, and CI's entry is namespace-scoped to `slotflow-dev`/`slotflow-prod`.
- **Registry**: ECR, one repository per image, immutable tags (git SHA), scan on push, keep the last 30 images. Nodes
  pull with their instance role; CI pushes through OIDC. No registry password exists.
- **Pod credentials**: IAM Roles for Service Accounts for External Secrets, CNPG backups and the EBS CSI driver.
- **Secrets**: AWS Secrets Manager, one JSON secret per environment (`slotflow/dev`, `slotflow/prod`), created empty by
  Terraform and filled by a person, so values never reach the state file. External Secrets syncs them to
  `slotflow-secrets`.
- **Backups**: CNPG barman-cloud to a versioned, encrypted, private S3 bucket.
- **Edge**: unchanged: Traefik (behind an NLB), cert-manager with Let's Encrypt, Cloudflare proxying CNAMEs to the NLB.
- **State**: S3 bucket from `infra/terraform/bootstrap`, locked with Terraform's S3 lock file (no DynamoDB).
- **Delivery**: `.github/workflows/deploy.yml` runs after CI succeeds on `main`: build both images, block fixable
  critical CVEs with Trivy, push by SHA, `helm upgrade --atomic` to dev, smoke-test `https://dev.<domain>/api/ready`,
  then the same for prod after approval on the `production` GitHub environment. A failed rollout or smoke test rolls
  back.

## Consequences
- About $210/month while running (docs/infra/finops.md): EKS charges $73/month for the control plane and the NAT
  gateway is ~$35. Scaling nodes to zero outside demos saves about a third; only `terraform destroy` stops everything.
- AWS needs a payment card; the Azure for Students argument of ADR 0008 no longer applies.
- The Azure Terraform is removed rather than kept in parallel: two unapplied clouds would drift.
- The open EKS endpoint is a deliberate trade-off (see docs/infra/SECURITY_SCANNING.md).
