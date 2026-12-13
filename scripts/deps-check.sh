#!/usr/bin/env bash
# List outdated backend (pip) and frontend (npm) packages, split into safe and major updates.
#
#   scripts/deps-check.sh            # report only
#   scripts/deps-check.sh --apply    # frontend: npm update (stays within the ^/~ ranges, so
#                                    # patch/minor only). Backend pins are edited by hand.
#
# Major upgrades are listed but never applied (project rule: only when asked).
cd "$(dirname "$0")/.." || exit 1

echo "== Backend (pip, pinned in backend/requirements*.txt) =="
python3 -m pip list --outdated --format=json 2>/dev/null | python3 -I -c '
import json, re, sys
pins = {}
for f in ("backend/requirements.txt", "backend/requirements-dev.txt"):
    for line in open(f):
        m = re.match(r"([A-Za-z0-9_.-]+)==", line.strip())
        if m: pins[m.group(1).lower().replace("_", "-")] = 1
rows = [p for p in json.load(sys.stdin) if p["name"].lower().replace("_", "-") in pins]
if not rows: print("all pinned packages up to date")
for p in rows:
    major = p["version"].split(".")[0] != p["latest_version"].split(".")[0]
    note = "MAJOR (hold)" if major else "safe: bump pin"
    print(p["name"], p["version"], "->", p["latest_version"], " ", note)
'

echo; echo "== Frontend (npm) =="
cd frontend || exit 1
[ -d node_modules ] || npm ci --no-audit --no-fund >/dev/null 2>&1
# columns: Package Current Wanted Latest. Wanted > Current means a safe in-range update.
npm outdated --json 2>/dev/null | python3 -I -c '
import json, sys
d = json.load(sys.stdin or "{}") if not sys.stdin.isatty() else {}
if not d: print("everything up to date")
for n, v in d.items():
    cur, want, lat = v.get("current"), v.get("wanted"), v.get("latest")
    note = []
    if want and want != cur: note.append(f"safe: -> {want}")
    if lat and lat.split(".")[0] != (cur or "").split(".")[0]: note.append(f"MAJOR {lat} (hold)")
    print(n, cur, "|", "; ".join(note) or f"latest {lat}")
'
if [ "${1:-}" = --apply ]; then
  echo; npm update --no-audit --no-fund >/dev/null 2>&1 && echo "✓ npm update applied (package-lock.json changed); run scripts/check.sh next" || echo "✗ npm update failed"
fi
