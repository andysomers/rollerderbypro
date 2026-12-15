#!/usr/bin/env bash
# Pre-push check: linters and type checks, then backend and frontend tests (the same checks CI runs).
#
#   scripts/check.sh            # lint + both suites, one-line summary each
#   scripts/check.sh --keep-going   # (default) run both even if the first fails
#
# Exit code is non-zero when anything failed.
D="$(dirname "$0")"
rc=0
"$D/lint.sh" || rc=1
"$D/test-backend.sh" --coverage || rc=1
"$D/test-frontend.sh" --coverage || rc=1
[ $rc -eq 0 ] && echo "All checks passed." || echo "Some checks failed."
exit $rc
