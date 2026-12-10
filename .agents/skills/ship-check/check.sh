#!/usr/bin/env bash
# Runs the same gate as CI, in order, and stops at the first failure.
set -u
cd "$(git rev-parse --show-toplevel)"

steps=(
  "typecheck|npm run typecheck"
  "lint|npm run lint"
  "dead code|npm run knip"
  "api contract|npm run api:check"
  "i18n|npm run i18n:check"
  "tests|npm test"
  "build|npx next build"
)

for s in "${steps[@]}"; do
  name="${s%%|*}"; cmd="${s#*|}"
  echo "=== $name: $cmd"
  if ! eval "$cmd"; then
    echo
    echo "FAILED at step: $name"
    exit 1
  fi
done
echo
echo "All ${#steps[@]} steps passed."
