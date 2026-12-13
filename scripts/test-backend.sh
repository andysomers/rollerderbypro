#!/usr/bin/env bash
# Backend (Django) tests with short output.
#
#   scripts/test-backend.sh                      # whole suite
#   scripts/test-backend.sh courses learning     # only these apps
#   scripts/test-backend.sh apps.courses.tests.SomeTestCase.test_name   # a module/class/test
#   scripts/test-backend.sh --coverage           # whole suite + coverage table
#   scripts/test-backend.sh -- --parallel        # anything after -- goes to manage.py test
#
# Prints a one-line summary on success and only the failures otherwise (VERBOSE=1 for all output).
. "$(dirname "$0")/lib.sh"
cd "$ROOT/backend" || exit 1

coverage=0; labels=(); extra=()
while [ $# -gt 0 ]; do
  case "$1" in
    --coverage) coverage=1 ;;
    --) shift; extra=("$@"); break ;;
    # a bare app name (no dot) becomes apps.<name>
    *.*) labels+=("$1") ;;
    *) labels+=("apps.$1") ;;
  esac
  shift
done

export DJANGO_SETTINGS_MODULE=config.settings.dev
if [ $coverage -eq 1 ]; then
  run_quiet "backend tests" coverage run manage.py test "${labels[@]}" "${extra[@]}" || exit $?
  coverage report | tail -n 40
else
  run_quiet "backend tests" python manage.py test "${labels[@]}" "${extra[@]}"
fi
