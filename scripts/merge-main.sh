#!/usr/bin/env bash
# Merge origin/main into the current branch. A conflict in whatsnew.md is resolved by keeping
# both sides (entries under the same date heading are combined). Any other conflict stops the
# script with the merge left in progress, so you can resolve it by hand.
#
#   scripts/merge-main.sh          # merge, commit, don't push
#   scripts/merge-main.sh --push   # also push the branch
#   scripts/merge-main.sh --from feature/planning [--push]   # merge another branch instead (a stacked PR's base)
. "$(dirname "$0")/lib.sh"
cd "$ROOT" || exit 1
set -u
base=main
[ "${1:-}" = --from ] && { base="${2:?--from needs a branch}"; shift 2; }
branch="$(git rev-parse --abbrev-ref HEAD)"
[ "$branch" = "$base" ] && { echo "✗ on $base; check out the PR branch first"; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "✗ working tree has uncommitted changes"; exit 1; }

git fetch -q origin "$base" || exit 1
if git merge --no-edit "origin/$base" >/tmp/merge.log 2>&1; then
  echo "✓ merged origin/$base into $branch (no conflicts)"
else
  others="$(git diff --name-only --diff-filter=U | grep -vx whatsnew.md)"
  if [ -n "$others" ]; then
    echo "✗ conflicts besides whatsnew.md, merge left in progress:"; echo "$others" | sed 's/^/  /'; exit 1
  fi
  py3 -I - <<'PY' || exit 1
import re
text = open("whatsnew.md").read()
# keep both sides: drop the conflict markers only
text = re.sub(r"^(<<<<<<<|=======|>>>>>>>).*\n", "", text, flags=re.M)
# combine repeated "## date" headings into one, keeping first-seen order (newest first)
head, *sections = re.split(r"(?m)^(?=## \d{4}-\d{2}-\d{2}\s*$)", text)
merged = {}
for s in sections:
    title, _, body = s.partition("\n")
    merged.setdefault(title.strip(), []).append(body.strip("\n"))
out = head.rstrip("\n") + "\n\n"
for title, bodies in merged.items():
    out += title + "\n\n" + "\n\n".join(b for b in bodies if b) + "\n\n"
out = re.sub(r"(?m)([^\n])\n(### )", r"\1\n\n\2", out)  # blank line before each feature heading
open("whatsnew.md", "w").write(out.rstrip("\n") + "\n")
PY
  git add whatsnew.md && git commit -q --no-edit || exit 1
  echo "✓ merged origin/$base into $branch; whatsnew.md conflict resolved by keeping both entries (check it reads well)"
fi
[ "${1:-}" = --push ] && git push -q -u origin "$branch" && echo "✓ pushed $branch"
exit 0
