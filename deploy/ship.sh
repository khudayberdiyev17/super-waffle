#!/usr/bin/env bash
# Builds EduNIS on this machine and installs it on the server (which is too small to build).
#
# Usage, from the Edunis folder (Git Bash on Windows works):
#   EDUNIS_SSH=ubuntu@1.2.3.4 deploy/ship.sh
# Optional: EDUNIS_DIR (default /opt/edunis on the server).
#
# Steps: build the image, export the mobile web app, back up the server's database, copy both over,
# restart the container. The server needs the repository checked out in EDUNIS_DIR and a filled .env.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
: "${EDUNIS_SSH:?Set EDUNIS_SSH, e.g. ubuntu@1.2.3.4}"
DIR="${EDUNIS_DIR:-/opt/edunis}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "1/5 build image edunis-app:latest"
docker build -t edunis-app:latest .

echo "2/5 export mobile web app"
(cd mobile && rm -rf dist && npx expo export -p web --clear)
tar -C mobile/dist -czf "$TMP/app-web.tgz" .

echo "3/5 back up the server database (skipped on the first install)"
ssh "$EDUNIS_SSH" "cd '$DIR' && if docker compose ps -q db 2>/dev/null | grep -q .; then deploy/backup.sh; fi"

echo "4/5 copy image and web app"
docker save edunis-app:latest | gzip -1 | ssh "$EDUNIS_SSH" "gunzip | docker load"
scp "$TMP/app-web.tgz" "$EDUNIS_SSH:/tmp/edunis-app-web.tgz"
ssh "$EDUNIS_SSH" "set -e; cd '$DIR'; git pull --ff-only; rm -rf app-web.new; mkdir app-web.new; tar -xzf /tmp/edunis-app-web.tgz -C app-web.new; rm /tmp/edunis-app-web.tgz; chmod -R a+rX app-web.new; rm -rf app-web.old; if [ -d app-web ]; then mv app-web app-web.old; fi; mv app-web.new app-web"

echo "5/5 restart"
ssh "$EDUNIS_SSH" "cd '$DIR' && docker compose up -d && docker image prune -f >/dev/null && docker compose ps"
echo "Done. Check https://dash.cybertron.uz and https://app.cybertron.uz"
