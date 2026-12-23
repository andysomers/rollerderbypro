#!/usr/bin/env bash
# Create Django migrations without a MySQL server: config.settings.dev only uses SQLite when `test` is in sys.argv, so this
# fakes it. Extra arguments go to makemigrations (an app label, a name, --check, --dry-run).
#
#   scripts/makemigrations.sh planning -n crew_members
#   scripts/makemigrations.sh --check --dry-run     # fails when a model change has no migration
. "$(dirname "$0")/lib.sh"
cd "$ROOT/backend" || exit 1
export DJANGO_SETTINGS_MODULE=config.settings.dev
python3 - "$@" <<'PY'
import sys
args = sys.argv[1:]
sys.argv = ['manage.py', 'test']
import django
django.setup()
from django.core.management import call_command
call_command('makemigrations', *args)
PY
