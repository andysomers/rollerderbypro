#!/usr/bin/env bash
# Frontend (Angular + Vitest) tests with short output.
#
#   scripts/test-frontend.sh                                   # whole suite
#   scripts/test-frontend.sh src/app/services/foo.spec.ts ...  # only these spec files
#   scripts/test-frontend.sh --coverage                        # whole suite + coverage report
#
# Installs dependencies first when needed. Without Node 22+ it runs in Docker. VERBOSE=1 streams all output.
. "$(dirname "$0")/lib.sh"

coverage=0; args=()
for a in "$@"; do
  if [ "$a" = --coverage ]; then coverage=1; else args+=("--include=$a"); fi
done

frontend_setup || exit $?
flags=(--watch=false)
[ $coverage -eq 1 ] && flags+=(--coverage)
run_quiet "frontend tests" frontend_run npx ng test "${flags[@]}" "${args[@]}"
