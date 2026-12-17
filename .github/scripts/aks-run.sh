#!/usr/bin/env bash
# Runs one command in the private AKS cluster through `az aks command invoke` and prints its JSON result (#265).
# The run-command API sometimes answers with a transient error ("Operation returned an invalid status 'OK'",
# a 5xx, or an empty result); one such answer used to end a whole load-test run. Retries with exponential
# backoff and jitter, at most AKS_RUN_ATTEMPTS times (default 5). Use it only for idempotent commands
# (status, get, logs, rollback to a fixed revision); `helm upgrade` is run once on purpose.
# Usage: aks-run.sh "<command>"   (needs RESOURCE_GROUP and AKS_NAME)
set -uo pipefail
cmd="$1"
attempts="${AKS_RUN_ATTEMPTS:-5}"
for i in $(seq 1 "$attempts"); do
  if out=$(az aks command invoke -g "$RESOURCE_GROUP" -n "$AKS_NAME" -o json --command "$cmd" 2>/tmp/aks-run.err) \
     && echo "$out" | jq -e '.exitCode != null' >/dev/null 2>&1; then
    echo "$out"
    exit 0
  fi
  echo "aks-run: attempt $i/$attempts failed: $(tail -n 1 /tmp/aks-run.err)" >&2
  [ "$i" -lt "$attempts" ] && sleep $(( (2 ** i) * 5 + RANDOM % 10 ))
done
echo "aks-run: giving up after $attempts attempts" >&2
exit 1
