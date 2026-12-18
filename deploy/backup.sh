#!/usr/bin/env bash
# Nightly database dump (files live in the database too). Cron example, 02:30 every night:
#   30 2 * * * /opt/edunis/deploy/backup.sh >> /var/log/edunis-backup.log 2>&1
# Copy the backups folder to a second place (another server or cloud storage) as well.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
mkdir -p backups
f="backups/edunis-$(date +%Y-%m-%d_%H%M).dump"
docker compose exec -T db pg_dump -U edunis -d edunis -Fc > "$f.part"
mv "$f.part" "$f"
find backups -name 'edunis-*.dump' -mtime +${KEEP_DAYS:-14} -delete
echo "$(date -Is) backup ok: $f ($(du -h "$f" | cut -f1))"
