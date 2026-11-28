#!/bin/sh
set -e

# Apply migrations on every start; Django skips the ones already applied.
python manage.py migrate --noinput

exec "$@"
