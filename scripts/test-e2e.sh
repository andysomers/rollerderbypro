#!/usr/bin/env bash
# End-to-end tests (Playwright) against the running local app, one scenario per big non-admin feature.
#
#   scripts/test-e2e.sh                       # all scenarios
#   scripts/test-e2e.sh live-game             # only scenarios whose file name matches
#   scripts/test-e2e.sh -- --headed --debug   # extra Playwright arguments
#
# The app must be running (scripts/app.sh start); BASE_URL / WEB_PORT point it elsewhere. Signs in as
# admin@rollerderby.pro / password (E2E_USER / E2E_PASSWORD override). Every scenario creates its own,
# uniquely named data, so it can run again on the same database. Not part of check.sh (CI has its own e2e job).
# Installs the packages and the browser when needed. Without Node 22+ it runs in the Playwright Docker image.
. "$(dirname "$0")/lib.sh"

filters=(); extra=()
while [ $# -gt 0 ]; do
  case "$1" in
    --) shift; extra=("$@"); break ;;
    *) filters+=("$1"); shift ;;
  esac
done

PORT="${WEB_PORT:-8080}"
export BASE_URL="${BASE_URL:-http://localhost:$PORT}"
curl -fs -o /dev/null "$BASE_URL/" || { echo "✗ $BASE_URL does not answer; start the app with scripts/app.sh start" >&2; exit 1; }

version="$(sed -n 's/.*"@playwright\/test": "\([0-9.]*\)".*/\1/p' "$ROOT/e2e/package.json")"
if use_host _frontend_host; then
  run_quiet "e2e packages" bash -c "cd '$ROOT/e2e' && npm ci --no-audit --no-fund && npx playwright install chromium" || exit 1
  e2e_run() { (cd "$ROOT/e2e" && "$@"); }
else
  need_docker "Node 22 or newer" || exit 1
  # In the container localhost is the container itself: the browser maps it to the PC running the app.
  e2e_run() {
    MSYS_NO_PATHCONV=1 docker run --rm --add-host=host.docker.internal:host-gateway \
      -v "$(host_path "$ROOT/e2e"):/e2e" -v rdp-e2e-node-modules:/e2e/node_modules -w /e2e \
      -e BASE_URL -e E2E_USER -e E2E_PASSWORD -e CI -e E2E_HOST_RESOLVER="MAP localhost host.docker.internal" \
      "mcr.microsoft.com/playwright:v$version-noble" "$@"
  }
  run_quiet "e2e packages (Docker)" e2e_run npm ci --no-audit --no-fund || exit 1
fi

reporter=(--reporter=list); [ -n "${CI:-}" ] && reporter=() # CI: the config's html report
run_quiet "e2e tests" e2e_run npx playwright test ${reporter[@]+"${reporter[@]}"} ${filters[@]+"${filters[@]}"} ${extra[@]+"${extra[@]}"}
