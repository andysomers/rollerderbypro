#!/usr/bin/env bash
# Enable the repo's git hooks (.githooks/) for this clone. Run once; undo with
# `git config --unset core.hooksPath`.
cd "$(dirname "$0")/.." && git config core.hooksPath .githooks && echo "✓ git hooks enabled (.githooks/pre-commit runs scripts/lint.sh --fast)"
