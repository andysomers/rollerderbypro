#!/usr/bin/env bash
# The local demo app (docker compose stack) on http://localhost:8080.
#
#   scripts/app.sh start      # build if needed and start in the background, wait until it answers
#   scripts/app.sh stop       # stop it, keep the data
#   scripts/app.sh restart    # stop + start (use after backend/frontend code changes)
#   scripts/app.sh status     # containers and whether the URL answers
#   scripts/app.sh logs [svc] # last 50 log lines (default: all services)
#   scripts/app.sh reset --yes  # DELETES ALL DATA (down -v) and starts from an empty Home League
#
# WEB_PORT overrides the port (default 8080). Login: admin@rollerderby.pro / password.
# There is no seed-data command in the repo: the app starts empty. Reset gets you back to that.
. "$(dirname "$0")/lib.sh"
cd "$ROOT" || exit 1
PORT="${WEB_PORT:-8080}"
URL="http://localhost:$PORT"

wait_up() {
  for _ in $(seq 1 120); do
    curl -fs -o /dev/null "$URL/" && { echo "✓ app is up at $URL"; return 0; }
    sleep 3
  done
  echo "✗ $URL did not answer within 6 minutes"; docker compose logs --tail 30; return 1
}
start() { run_quiet "docker compose up" docker compose up -d --build && wait_up; }
stop()  { run_quiet "docker compose stop" docker compose stop; }

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  restart) stop && start ;;
  status)
    docker compose ps --format 'table {{.Service}}\t{{.Status}}'
    curl -fs -o /dev/null "$URL/" && echo "✓ $URL answers" || echo "✗ $URL does not answer" ;;
  logs) docker compose logs --tail 50 "${@:2}" ;;
  reset)
    [ "${2:-}" = --yes ] || { echo "reset deletes all local data; re-run with --yes"; exit 2; }
    run_quiet "docker compose down -v" docker compose down -v && start ;;
  *) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
