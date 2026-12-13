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
    printf '  full log: %s\n' "$log"
    return $rc
  fi
  rm -f "$log"
}

# Last "Ran N tests" / "Tests  N passed" style line, if any.
summary_line() {
  local l
  l="$(grep -E '^Ran [0-9]+ tests?|Tests +[0-9]+ (passed|failed)' "$1" | tail -1)"
  [ -n "$l" ] && printf ' - %s' "$(echo "$l" | sed 's/^ *//')"
  return 0
}

# Failure-related lines (Django FAIL/ERROR blocks, Vitest FAIL/AssertionError), capped.
print_failures() {
  local log="$1" hits
  hits="$(grep -nE '^(FAIL|ERROR):|^ *(FAIL|×|✗)|AssertionError|Error:|Traceback|^Ran [0-9]+|^FAILED|Tests +[0-9]+' "$log" | head -${MAX_LINES:-40})"
  if [ -n "$hits" ]; then echo "$hits" | sed 's/^/  /'; else tail -n 20 "$log" | sed 's/^/  /'; fi
}
