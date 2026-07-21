#!/usr/bin/env bash
set -euo pipefail
cd ~/apps/PG77-real-core-v2
BK="$HOME/pg77-db-backup-before-reset-$(date +%Y%m%d-%H%M%S).sql"
DBURL="$(grep -oP '(?<=^DATABASE_URL=).+' .env | tr -d '"' | head -1)"
# strip any ?query (e.g. ?schema=public) that pg_dump rejects
DBURL="${DBURL%%\?*}"
pg_dump "$DBURL" > "$BK"
ls -lh "$BK"
echo "BACKUP DONE: $BK"
