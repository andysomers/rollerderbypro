#!/usr/bin/env bash
# Backend (Django) tests with short output.
#
#   scripts/test-backend.sh                      # whole suite (parallel, one worker per CPU)
#   scripts/test-backend.sh courses learning     # only these apps
#   scripts/test-backend.sh apps.courses.tests.SomeTestCase.test_name   # a module/class/test
#   scripts/test-backend.sh --coverage           # whole suite + coverage table
#   scripts/test-backend.sh -- --parallel=1      # anything after -- goes to manage.py test
#
# Prints a one-line summary on success and only the failures otherwise (VERBOSE=1 for all output).
# Without Python and the requirements on this computer it runs in Docker.
. "$(dirname "$0")/lib.sh"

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

# The whole suite runs in parallel; a few labels are faster in one process.
[ ${#labels[@]} -eq 0 ] && [ ${#extra[@]} -eq 0 ] && extra=(--parallel)

export DJANGO_SETTINGS_MODULE=config.settings.dev
backend_setup || exit $?
if [ $coverage -eq 1 ]; then
  run_quiet "backend tests" backend_run coverage run manage.py test "${labels[@]}" "${extra[@]}" || exit $?
  # backend/.coveragerc writes one data file per process; merge them before reporting.
  backend_run coverage combine >/dev/null
  backend_run coverage report | tail -n 40
else
  run_quiet "backend tests" backend_run python manage.py test "${labels[@]}" "${extra[@]}"
fi
