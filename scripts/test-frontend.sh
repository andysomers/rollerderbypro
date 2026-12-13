#!/usr/bin/env bash
# Frontend (Angular + Vitest) tests with short output.
#
#   scripts/test-frontend.sh                                   # whole suite
#   scripts/test-frontend.sh src/app/services/foo.spec.ts ...  # only these spec files
#   scripts/test-frontend.sh --coverage                        # whole suite + coverage report
#
# Installs dependencies first when node_modules is missing. VERBOSE=1 streams all output.
. "$(dirname "$0")/lib.sh"
cd "$ROOT/frontend" || exit 1

coverage=0; args=()
for a in "$@"; do
  if [ "$a" = --coverage ]; then coverage=1; else args+=("--include=$a"); fi
done

if [ ! -d node_modules ]; then
  run_quiet "npm ci" npm ci --no-audit --no-fund || exit $?
fi
flags=(--watch=false)
[ $coverage -eq 1 ] && flags+=(--coverage)
run_quiet "frontend tests" npx ng test "${flags[@]}" "${args[@]}"
