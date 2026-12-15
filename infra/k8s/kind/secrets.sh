#!/usr/bin/env bash
# Local cluster only: creates the app Secret with random values if it does not exist yet. On EKS the same Secret is
# synced from AWS Secrets Manager by External Secrets (infra/k8s/platform/secrets); nothing here is ever committed.
set -euo pipefail
NS="${1:-slotflow-dev}"
KUBECTL="${KUBECTL:-kubectl}"
if "$KUBECTL" -n "$NS" get secret slotflow-secrets >/dev/null 2>&1; then echo "slotflow-secrets exists in $NS"; exit 0; fi
rand() { head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }
"$KUBECTL" -n "$NS" create secret generic slotflow-secrets \
  --from-literal=ENCRYPTION_KEY="$(rand 32)" \
  --from-literal=NOTIFY_BOT_WEBHOOK_SECRET="$(rand 16)"
echo "created slotflow-secrets in $NS"
