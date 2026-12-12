#!/usr/bin/env bash
# Installs the cluster platform for SlotFlow. Idempotent: safe to re-run after changing a values file.
#   infra/k8s/platform/install.sh kind   # local rehearsal cluster (infra/k8s/kind/cluster.yaml)
#   infra/k8s/platform/install.sh aks    # Azure cluster created by infra/terraform
# Every chart version is pinned; bump them deliberately in a PR.
set -euo pipefail
TARGET="${1:-kind}"
DIR="$(cd "$(dirname "$0")" && pwd)"
V="$DIR/values"
HELM="${HELM:-helm}"
KUBECTL="${KUBECTL:-kubectl}"

repo() { "$HELM" repo add "$1" "$2" >/dev/null 2>&1 || true; }
repo traefik https://traefik.github.io/charts
repo jetstack https://charts.jetstack.io
repo cnpg https://cloudnative-pg.github.io/charts
repo prometheus-community https://prometheus-community.github.io/helm-charts
repo grafana https://grafana.github.io/helm-charts
repo grafana-community https://grafana-community.github.io/helm-charts
repo open-telemetry https://open-telemetry.github.io/opentelemetry-helm-charts
repo metrics-server https://kubernetes-sigs.github.io/metrics-server/
repo external-secrets https://charts.external-secrets.io
"$HELM" repo update >/dev/null

install() { # release chart version namespace [values files...] [-- extra helm args...]
  local rel="$1" chart="$2" ver="$3" ns="$4"; shift 4
  local args=()
  while [ $# -gt 0 ]; do
    if [ "$1" = "--" ]; then shift; args+=("$@"); break; fi
    [ -f "$1" ] && args+=(-f "$1")
    shift
  done
  echo "==> $rel ($chart $ver) in $ns"
  "$HELM" upgrade --install "$rel" "$chart" --version "$ver" -n "$ns" --create-namespace --wait --timeout 10m "${args[@]}"
}

"$KUBECTL" apply -f "$DIR/namespaces.yaml"

# ServiceMonitor/PodMonitor CRDs first: cert-manager, Traefik and CNPG ship monitors with their charts.
install prometheus-operator-crds prometheus-community/prometheus-operator-crds 33.0.2 kube-system

# kind has no metrics API; AKS ships metrics-server already (needed by the HPA).
if [ "$TARGET" = kind ]; then
  install metrics-server metrics-server/metrics-server 3.14.0 kube-system "$V/metrics-server-kind.yaml"
fi

install cert-manager jetstack/cert-manager v1.21.3 cert-manager "$V/cert-manager.yaml"
install traefik traefik/traefik 43.2.0 traefik "$V/traefik.yaml" "$V/traefik-$TARGET.yaml"
"$KUBECTL" apply -f "$DIR/issuers-$TARGET.yaml"

install cnpg cnpg/cloudnative-pg 0.30.0 cnpg-system "$V/cnpg.yaml"
# Backups and point-in-time recovery (CNPG-I plugin; the in-tree barmanObjectStore is deprecated). Needs cert-manager.
install plugin-barman-cloud cnpg/plugin-barman-cloud 0.9.0 cnpg-system

# Grafana admin password: generated once in the cluster, never in git.
"$KUBECTL" -n observability get secret grafana-admin >/dev/null 2>&1 || \
  "$KUBECTL" -n observability create secret generic grafana-admin \
    --from-literal=admin-user=admin --from-literal=admin-password="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
install kube-prometheus-stack prometheus-community/kube-prometheus-stack 96.2.0 observability "$V/kube-prometheus-stack.yaml" "$V/kube-prometheus-stack-$TARGET.yaml"
install loki grafana/loki 7.7.0 observability "$V/loki.yaml"
install tempo grafana-community/tempo 3.2.2 observability "$V/tempo.yaml"
install otel-collector open-telemetry/opentelemetry-collector 0.184.3 observability "$V/otel-collector.yaml"
install otel-agent open-telemetry/opentelemetry-collector 0.184.3 observability "$V/otel-agent.yaml"

if [ "$TARGET" = aks ]; then
  # From infra/terraform outputs: external_secrets_client_id, key_vault_uri.
  : "${ESO_CLIENT_ID:?export ESO_CLIENT_ID=$(terraform -chdir=infra/terraform output -raw external_secrets_client_id)}"
  : "${KEY_VAULT_URI:?export KEY_VAULT_URI=$(terraform -chdir=infra/terraform output -raw key_vault_uri)}"
  install external-secrets external-secrets/external-secrets 2.15.0 external-secrets "$V/external-secrets.yaml" "$V/external-secrets-aks.yaml" \
    -- --set-string "serviceAccount.annotations.azure\.workload\.identity/client-id=$ESO_CLIENT_ID"
  envsubst '${KEY_VAULT_URI}' < "$DIR/secrets/aks.yaml" | "$KUBECTL" apply -f -
else
  install external-secrets external-secrets/external-secrets 2.15.0 external-secrets "$V/external-secrets.yaml"
fi

# Backup target first (the clusters archive WAL to it from their first minute), then the databases.
if [ "$TARGET" = aks ]; then
  : "${BACKUP_CONTAINER_URL:?export BACKUP_CONTAINER_URL=$(terraform -chdir=infra/terraform output -raw backup_container_url)}"
  : "${DB_BACKUP_CLIENT_ID:?export DB_BACKUP_CLIENT_ID=$(terraform -chdir=infra/terraform output -raw db_backup_client_id)}"
  envsubst '${BACKUP_CONTAINER_URL}' < "$DIR/backup/objectstore-aks.yaml" | "$KUBECTL" apply -f -
else
  "$DIR/backup/azurite-kind.sh"
  "$KUBECTL" apply -f "$DIR/backup/azurite-kind.yaml"
fi

# Database (CloudNativePG cluster + PgBouncer pooler + daily backup) and the alert rules / dashboards.
"$KUBECTL" apply -f "$DIR/database/dev.yaml"
[ "$TARGET" = aks ] && "$KUBECTL" apply -f "$DIR/database/prod.yaml"
if [ "$TARGET" = aks ]; then
  # Workload Identity for the barman sidecar: the cluster's service account carries the backup identity's client id.
  for ns in slotflow-dev slotflow-prod; do
    "$KUBECTL" -n "$ns" patch cluster slotflow-db --type merge -p "{\"spec\":{\"serviceAccountTemplate\":{\"metadata\":{\"annotations\":{\"azure.workload.identity/client-id\":\"$DB_BACKUP_CLIENT_ID\"}}},\"inheritedMetadata\":{\"labels\":{\"azure.workload.identity/use\":\"true\"}}}}"
  done
fi
if [ -d "$DIR/observability" ]; then "$KUBECTL" apply -f "$DIR/observability/"; fi
# Phone alerts need the team's Telegram chat id and a bot-token Secret (see alerting/telegram.yaml).
if [ -n "${TELEGRAM_ALERT_CHAT_ID:-}" ]; then
  envsubst '${TELEGRAM_ALERT_CHAT_ID}' < "$DIR/alerting/telegram.yaml" | "$KUBECTL" apply -f -
else
  echo "TELEGRAM_ALERT_CHAT_ID not set: alerts stay in Alertmanager (no phone delivery yet)"
fi
# AI On-Call Responder (#63): the worker image runs dist/oncall.mjs. Needs ONCALL_IMAGE (the worker image tag) and the Secret from alerting/oncall-responder.yaml.
if [ -n "${ONCALL_IMAGE:-}" ] && [ -n "${TELEGRAM_ALERT_CHAT_ID:-}" ]; then
  envsubst '${ONCALL_IMAGE} ${GITHUB_REPO} ${TELEGRAM_ALERT_CHAT_ID}' < "$DIR/alerting/oncall-responder.yaml" | "$KUBECTL" apply -f -
else
  echo "ONCALL_IMAGE not set: alerts arrive without the AI diagnosis"
fi
echo "platform ready ($TARGET)"
