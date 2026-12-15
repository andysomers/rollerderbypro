# Shared helpers for the scripts in this folder. Source it, don't run it.
# shellcheck shell=bash

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# run_quiet <label> <command...>
# Runs the command with all output captured to a temp log. Prints one line when it
# passes, and the tail of the log (failure lines first) when it fails. Returns the
# command's exit code. Set VERBOSE=1 to stream the full output instead.
run_quiet() {
  local label="$1"; shift
  if [ "${VERBOSE:-0}" = 1 ]; then
    "$@"; return $?
  fi
  local log start rc
  log="$(mktemp)"; start=$SECONDS
  "$@" >"$log" 2>&1; rc=$?
  if [ $rc -eq 0 ]; then
    printf '✓ %s (%ss)%s\n' "$label" $((SECONDS - start)) "$(summary_line "$log")"
  else
    printf '✗ %s failed (exit %s, %ss)\n' "$label" "$rc" $((SECONDS - start))
    print_failures "$log"
    printf '  full log: %s\n' "$(host_path "$log")"
    return $rc
  fi
  rm -f "$log"
}

# Last "Ran N tests" / "Tests  N passed" style line, if any.
summary_line() {
  local l
  l="$(grep -E '^Ran [0-9]+ tests?|Tests +[0-9]+ (passed|failed)|^ +[0-9]+ passed' "$1" | tail -1)"
  [ -n "$l" ] && printf ' - %s' "$(echo "$l" | sed 's/^ *//')"
  return 0
}

# Failure-related lines (Django FAIL/ERROR blocks, Vitest FAIL/AssertionError), capped.
print_failures() {
  local log="$1" hits
  hits="$(grep -nE '^(FAIL|ERROR):|^ *(FAIL|×|✗)|AssertionError|Error:|Traceback|^Ran [0-9]+|^FAILED|Tests +[0-9]+' "$log" | head -${MAX_LINES:-40})"
  if [ -n "$hits" ]; then echo "$hits" | sed 's/^/  /'; else tail -n 20 "$log" | sed 's/^/  /'; fi
}

# --- Host tools or Docker ----------------------------------------------------
# Each script uses the tools on this computer when they can do the job, and a
# container when they can't (an old Node, no Python). RDP_DOCKER=1 forces containers.

# A path in the form Docker and Windows programs understand (Git Bash says /d/...).
host_path() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }

use_host() { [ "${RDP_DOCKER:-0}" != 1 ] && "$@" >/dev/null 2>&1; }

need_docker() {
  docker info >/dev/null 2>&1 && return 0
  echo "✗ $1 is not available here and Docker is not running" >&2
  return 1
}

# in_repo <dir> [docker run options...] <image> <command...>: run in /repo/<dir>.
in_repo() {
  local dir="$1"; shift
  MSYS_NO_PATHCONV=1 docker run --rm -v "$(host_path "$ROOT"):/repo" -w "/repo/$dir" "$@"
}

# python3 for the small helper programs in these scripts; reads stdin, cwd = repo root.
py3() {
  if use_host python3 -c ''; then python3 "$@"; else in_repo . -i python:3.14-slim python "$@"; fi
}

# Backend: backend_setup once, then backend_run <command...> (runs in backend/).
_backend_host() { python -c 'import django, rest_framework, corsheaders, jwt, coverage'; }
_backend_image() {
  # backend/Dockerfile plus the test-only requirements; cached, so quick after the first time.
  docker build -q -t rdp-scripts-backend-base "$(host_path "$ROOT/backend")" &&
    printf 'FROM rdp-scripts-backend-base\nCOPY requirements-dev.txt /tmp/\nRUN pip install --no-cache-dir -r /tmp/requirements-dev.txt\n' |
    docker build -q -t rdp-scripts-backend -f - "$(host_path "$ROOT/backend")"
}
backend_setup() {
  if use_host _backend_host; then BACKEND=host; return 0; fi
  need_docker "Python with the backend requirements" || return 1
  BACKEND=docker
  run_quiet "backend test image (Docker)" _backend_image
}
backend_run() {
  if [ "$BACKEND" = host ]; then (cd "$ROOT/backend" && "$@")
  else in_repo backend -e DJANGO_SETTINGS_MODULE --entrypoint env rdp-scripts-backend "$@"; fi
}

# Frontend: frontend_setup once, then frontend_run <command...> (runs in frontend/).
# In Docker, node_modules lives in a named volume so the one on disk is left alone.
_frontend_host() { node -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)'; }
frontend_run() {
  if [ "$FRONTEND" = host ]; then (cd "$ROOT/frontend" && "$@")
  else in_repo frontend -v rdp-scripts-node-modules:/repo/frontend/node_modules -e NG_CLI_ANALYTICS=false node:26-bookworm "$@"; fi
}
frontend_setup() {
  if use_host _frontend_host; then
    FRONTEND=host
    [ -x "$ROOT/frontend/node_modules/.bin/ng" ] && [ -x "$ROOT/frontend/node_modules/.bin/eslint" ] || run_quiet "npm ci" frontend_run npm ci --no-audit --no-fund
    return
  fi
  need_docker "Node 22 or newer" || return 1
  FRONTEND=docker
  # reinstall only when package-lock.json has changed
  run_quiet "frontend packages (Docker)" frontend_run sh -c '
    want=$(sha256sum package-lock.json | cut -d" " -f1)
    [ "$(cat node_modules/.lock-hash 2>/dev/null)" = "$want" ] ||
      { npm ci --no-audit --no-fund && echo "$want" > node_modules/.lock-hash; }'
}
