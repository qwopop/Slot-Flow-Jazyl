#!/usr/bin/env bash
# Offline checks for everything under infra/: the Helm chart, the platform manifests and Terraform.
# Needs helm, kubeconform, terraform and envsubst on PATH; no cloud credentials and no cluster.
# CI runs it in .github/workflows/infra.yml (#207); run it locally before an infra PR.
set -euo pipefail
cd "$(dirname "$0")/.."

K8S_VERSION=1.31.0
CRDS='https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json'
kc() { kubeconform -strict -summary -kubernetes-version "$K8S_VERSION" -schema-location default -schema-location "$CRDS" "$@"; }

chart=infra/helm/slotflow
echo "== Helm chart: lint and render with every values file"
for values in "$chart/values-dev.yaml" "$chart/values-prod.yaml" infra/k8s/kind/values-kind.yaml infra/k8s/kind/values-loadtest.yaml; do
  echo "-- $values"
  helm lint --strict --quiet "$chart" -f "$values"
  helm template slotflow "$chart" -n slotflow -f "$values" | kc
done

echo "== Platform manifests (envsubst templates rendered with dummy values, as install.sh renders them)"
export TELEGRAM_ALERT_CHAT_ID=-1000000000000 ONCALL_IMAGE=example.invalid/oncall:ci GITHUB_REPO=owner/repo \
  KEY_VAULT_URI=https://example.vault.azure.net/ BACKUP_CONTAINER_URL=https://example.blob.core.windows.net/backups
vars='${TELEGRAM_ALERT_CHAT_ID} ${ONCALL_IMAGE} ${GITHUB_REPO} ${KEY_VAULT_URI} ${BACKUP_CONTAINER_URL}'
# values/ holds Helm values for upstream charts, not manifests.
find infra/k8s/platform -name '*.yaml' -not -path '*/values/*' | sort | while read -r f; do
  printf -- '---\n'; envsubst "$vars" < "$f"
done | kc

echo "== Terraform: fmt, init without a backend, validate"
terraform -chdir=infra/terraform fmt -check -recursive
for dir in infra/terraform infra/terraform/bootstrap; do
  echo "-- $dir"
  terraform -chdir="$dir" init -backend=false -input=false -lockfile=readonly >/dev/null
  terraform -chdir="$dir" validate -no-color
done
echo "infra checks passed"
