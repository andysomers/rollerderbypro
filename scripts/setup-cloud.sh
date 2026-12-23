#!/usr/bin/env bash
# One-time setup of a cloud session (no Docker, no MySQL headers): installs the backend requirements without
# mysqlclient (dev uses SQLite) and the frontend packages, so test-backend.sh, test-frontend.sh and lint.sh run on the host
# instead of trying Docker.
#
#   scripts/setup-cloud.sh
. "$(dirname "$0")/lib.sh"
cd "$ROOT" || exit 1
req="$(mktemp)"
grep -vi '^mysqlclient' backend/requirements.txt > "$req"
run_quiet "backend requirements (without mysqlclient)" python3 -m pip install -q -r "$req" -r backend/requirements-dev.txt || exit $?
rm -f "$req"
frontend_setup
