#!/usr/bin/env bash
# Ships the commit at HEAD to the host and applies it there.
#
# A commit, not a working tree: what runs on the host is something `git show`
# can reproduce, and a half-edited file on somebody's machine cannot leak into
# it. Uncommitted work is therefore ignored, and the script says so.
set -euo pipefail

# The default is the staging host. Production is always named explicitly.
host=${RANZA_DEPLOY_HOST:-root@46.225.168.54}
root=/opt/apps/ranza
revision=$(git rev-parse --short HEAD)

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "note: uncommitted changes are not deployed; shipping HEAD ($revision)" >&2
fi

# Extract beside the live tree and rename, so a transfer that dies halfway
# leaves the previous source in place rather than a directory missing its
# second half.
git archive --format=tar --prefix=src.new/ HEAD |
  ssh "$host" "set -e
    mkdir -p $root && cd $root
    rm -rf src.new && tar -xf -
    rm -rf src && mv src.new src
    echo $revision > src/.revision"

# The production host is rolled out by deploy/rollout.sh, not by apply.sh, which
# recreates every replica together and, run without COMPOSE_FILE, would apply the
# STAGING file to the same compose project and remove PgBouncer as an orphan.
# RANZA_SHIP_ONLY=1 therefore stops after the tree is in place.
if [ -n "${RANZA_SHIP_ONLY:-}" ]; then
  echo "shipped $revision to $host:$root/src; not applied (RANZA_SHIP_ONLY)"
  exit 0
fi

ssh "$host" "RANZA_REVISION=$revision $root/src/deploy/apply.sh"
