#!/usr/bin/env bash
# Linters and type checks: Ruff (backend), ESLint and tsc (frontend).
#
#   scripts/lint.sh            # everything
#   scripts/lint.sh --fast     # Ruff + ESLint only (what the pre-commit hook runs; skips tsc)
#   scripts/lint.sh --fix      # also apply Ruff's and ESLint's safe automatic fixes
#
# Prints one line per tool on success and only the findings otherwise (VERBOSE=1 for all output).
# Without Ruff or Node 22+ on this computer it runs in Docker.
#
# Existing ESLint findings are baselined in frontend/eslint-suppressions.json: they don't fail,
# new ones do. After fixing some, shrink the baseline with `npx eslint . --prune-suppressions`
# (in frontend/). Existing Ruff findings are ignored per file in backend/ruff.toml.
. "$(dirname "$0")/lib.sh"

fast=0; fix=0
for a in "$@"; do
  case "$a" in
    --fast) fast=1 ;;
    --fix) fix=1 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done

# The Ruff version pinned in backend/requirements-dev.txt.
ruff_version="$(sed -n 's/^ruff==//p' "$ROOT/backend/requirements-dev.txt")"
_ruff_host() { [ "$(ruff --version 2>/dev/null | awk '{print $2}')" = "$ruff_version" ]; }
ruff_run() {
  if use_host _ruff_host; then (cd "$ROOT/backend" && ruff "$@")
  else
    need_docker "Ruff $ruff_version" || return 1
    in_repo backend -e RUFF_CACHE_DIR=/tmp/ruff python:3.14-slim sh -c 'pip install -q --no-cache-dir --root-user-action=ignore "ruff==$0" && ruff "$@"' "$ruff_version" "$@"
  fi
}

rc=0
ruff_args=(check .); [ $fix -eq 1 ] && ruff_args+=(--fix)
run_quiet "ruff (backend)" ruff_run "${ruff_args[@]}" || rc=1

frontend_setup || exit 1
eslint_args=(npx eslint . --max-warnings 0); [ $fix -eq 1 ] && eslint_args+=(--fix)
run_quiet "eslint (frontend)" frontend_run "${eslint_args[@]}" || rc=1
if [ $fast -eq 0 ]; then
  run_quiet "tsc (frontend)" frontend_run npm run typecheck --silent || rc=1
fi

[ $rc -eq 0 ] && echo "Lint passed." || echo "Lint failed."
exit $rc
