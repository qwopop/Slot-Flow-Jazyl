#!/usr/bin/env bash
# kind only: creates the Azurite account key once (kept in the cluster, never in git) and the connection-string
# Secret the dev ObjectStore reads. Idempotent.
set -euo pipefail
KUBECTL="${KUBECTL:-kubectl}"
ACCOUNT=slotflowbackup
"$KUBECTL" create namespace azurite --dry-run=client -o yaml | "$KUBECTL" apply -f - >/dev/null
if "$KUBECTL" -n azurite get secret azurite-accounts >/dev/null 2>&1; then
  KEY="$("$KUBECTL" -n azurite get secret azurite-accounts -o jsonpath='{.data.AZURITE_ACCOUNTS}' | base64 -d | cut -d: -f2-)"
else
  KEY="$(head -c 48 /dev/urandom | base64 | tr -d '\n')"
  "$KUBECTL" -n azurite create secret generic azurite-accounts --from-literal=AZURITE_ACCOUNTS="$ACCOUNT:$KEY"
fi
CONN="DefaultEndpointsProtocol=http;AccountName=$ACCOUNT;AccountKey=$KEY;BlobEndpoint=http://azurite.azurite.svc:10000/$ACCOUNT;"
"$KUBECTL" -n slotflow-dev create secret generic backup-azure --from-literal=AZURE_CONNECTION_STRING="$CONN" \
  --dry-run=client -o yaml | "$KUBECTL" apply -f - >/dev/null
echo "azurite account $ACCOUNT ready"
