#!/usr/bin/env bash
# Gives each environment's Secrets Manager secret (slotflow/dev, slotflow/prod) a fresh ENCRYPTION_KEY, but only when
# the secret has no value yet. A stored key is never replaced: it decrypts channel credentials already in the database.
# The key is masked in the log and never printed.
set -euo pipefail
for env in dev prod; do
  id="slotflow/${env}"
  if err="$(aws secretsmanager get-secret-value --secret-id "$id" --query VersionId --output text 2>&1 >/dev/null)"; then
    echo "${id}: already has a value, left unchanged"
    continue
  fi
  # Only "no value yet" is safe to fill; any other error (access, throttling) stops the run.
  if ! grep -q "ResourceNotFoundException" <<<"$err"; then
    echo "${id}: could not read it: ${err}" >&2
    exit 1
  fi
  key="$(openssl rand -hex 32)"
  echo "::add-mask::${key}"
  aws secretsmanager put-secret-value --secret-id "$id" --secret-string "{\"ENCRYPTION_KEY\":\"${key}\"}" >/dev/null
  echo "${id}: ENCRYPTION_KEY generated and stored"
done
