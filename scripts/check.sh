#!/usr/bin/env bash
# Pre-push check: backend tests, then frontend tests (the same suites CI runs).
# There are no linters configured in this repo; add them here when there are.
#
#   scripts/check.sh            # both suites, stop reporting at a one-line summary each
#   scripts/check.sh --keep-going   # (default) run both even if the first fails
#
# Exit code is non-zero when anything failed.
D="$(dirname "$0")"
rc=0
"$D/test-backend.sh" --coverage || rc=1
"$D/test-frontend.sh" --coverage || rc=1
[ $rc -eq 0 ] && echo "All checks passed." || echo "Some checks failed."
exit $rc
