#!/usr/bin/env bash
# Restore PocketBase volumes from a backup made by copying
# /var/lib/docker/volumes/<project>_pocketbase_* into a folder.
#
# Usage: scripts/restore-compose-volumes.sh <backup-dir>/volumes [--force]
#
# Works regardless of the compose project name: it runs a throwaway container
# from the app service, so the service's own volumes are the ones written to.
set -euo pipefail

SRC="${1:?usage: $0 <backup>/volumes [--force]}"
FORCE="${2:-}"
SRC="$(cd "$SRC" && pwd)"

find_dir() { # first dir matching *_<name>/_data
  local d
  d=$(find "$SRC" -maxdepth 2 -type d -path "*_$1/_data" | head -n1)
  [ -n "$d" ] || { echo "missing *_$1/_data under $SRC" >&2; exit 1; }
  echo "$d"
}
DATA=$(find_dir pocketbase_data)
HOOKS=$(find_dir pocketbase_hooks)

echo "Stopping app (if running)..."
docker compose stop app >/dev/null 2>&1 || true

docker compose run --rm --no-deps -T \
  -v "$DATA:/restore/data:ro" \
  -v "$HOOKS:/restore/hooks:ro" \
  -e FORCE="$FORCE" \
  --entrypoint sh app -c '
    set -e
    PB=/app/pocketbase
    if [ -f $PB/pb_data/data.db ] && [ "$FORCE" != "--force" ]; then
      echo "pb_data volume already has a data.db; re-run with --force to overwrite" >&2
      exit 1
    fi
    for d in pb_data pb_hooks; do
      find $PB/$d -mindepth 1 -delete
    done
    cp -a /restore/data/. $PB/pb_data/
    cp -a /restore/hooks/. $PB/pb_hooks/
    ls -la $PB/pb_data
  '

echo "Restore done. Start with: docker compose up -d   (add --profile tunnel for cloudflared)"
