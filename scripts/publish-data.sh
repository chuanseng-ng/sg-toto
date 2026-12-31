#!/usr/bin/env bash
# Commits public/data/draws.json as draws.json on the `data` branch and pushes it,
# without touching the checked-out branch. Used by the update workflow.
set -euo pipefail

draw=$(node -p "require('./public/data/draws.json').draws.at(-1).draw")
work="$(mktemp -d)/data"

status=0
git ls-remote --exit-code --heads origin refs/heads/data >/dev/null || status=$?
case "$status" in
  0)
    git fetch --no-tags --depth=1 origin +refs/heads/data:refs/remotes/origin/data
    git worktree add --detach "$work" refs/remotes/origin/data
    ;;
  2)
    git worktree add --orphan -b data "$work"
    ;;
  *)
    exit "$status"
    ;;
esac

cp public/data/draws.json "$work/draws.json"
git -C "$work" add draws.json
if git -C "$work" diff --cached --quiet; then
  echo "Nothing to publish: the data branch already has these results."
  git worktree remove --force "$work"
  exit 0
fi
git -C "$work" \
  -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit -m "data: results up to draw $draw"
# Pushed from the main checkout, where the workflow's credentials are set up.
git push origin "$(git -C "$work" rev-parse HEAD):refs/heads/data"
git worktree remove --force "$work"
