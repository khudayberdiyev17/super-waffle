#!/usr/bin/env bash
# Builds EduNIS on this machine and installs it on the server (which is too small to build).
#
# Usage, from the Edunis folder (Git Bash on Windows works):
#   EDUNIS_SSH=ubuntu@1.2.3.4 deploy/ship.sh
# Optional: EDUNIS_DIR (default /opt/edunis on the server).
#
# Steps: build the image, export the mobile web app, back up the server's database, copy both over,
# restart the container, then send changes in mobile/ to installed Android apps (EAS Update).
# The server needs the repository checked out in EDUNIS_DIR and a filled .env.
# MOBILE_UPDATE=0 skips the EAS Update step; MOBILE_UPDATE=1 sends one even without changes in mobile/.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
: "${EDUNIS_SSH:?Set EDUNIS_SSH, e.g. ubuntu@1.2.3.4}"
DIR="${EDUNIS_DIR:-/opt/edunis}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "1/6 build image edunis-app:latest"
docker build -t edunis-app:latest .

echo "2/6 export mobile web app"
(cd mobile && rm -rf dist && npx expo export -p web --clear)
tar -C mobile/dist -czf "$TMP/app-web.tgz" .

echo "3/6 back up the server database (skipped on the first install)"
ssh "$EDUNIS_SSH" "cd '$DIR' && if docker compose ps -q db 2>/dev/null | grep -q .; then bash deploy/backup.sh; fi"

echo "4/6 copy image and web app"
docker save edunis-app:latest | gzip -1 | ssh "$EDUNIS_SSH" "gunzip | docker load"
scp "$TMP/app-web.tgz" "$EDUNIS_SSH:/tmp/edunis-app-web.tgz"
ssh "$EDUNIS_SSH" "set -e; cd '$DIR'; git pull --ff-only; rm -rf app-web.new; mkdir app-web.new; tar -xzf /tmp/edunis-app-web.tgz -C app-web.new; rm /tmp/edunis-app-web.tgz; chmod -R a+rX app-web.new; rm -rf app-web.old; if [ -d app-web ]; then mv app-web app-web.old; fi; mv app-web.new app-web"

echo "5/6 restart"
ssh "$EDUNIS_SSH" "cd '$DIR' && docker compose up -d && docker image prune -f >/dev/null && docker compose ps"

echo "6/6 update installed Android apps (EAS Update)"
# The last commit sent this way is kept in .local-eas-update (not in git); only changes in mobile/ count.
LAST="$(cat .local-eas-update 2>/dev/null || true)"
if [ "${MOBILE_UPDATE:-auto}" = 0 ]; then
  echo "skipped (MOBILE_UPDATE=0)"
elif [ "${MOBILE_UPDATE:-auto}" != 1 ] && [ -n "$LAST" ] && git diff --quiet "$LAST" HEAD -- mobile/; then
  echo "no changes in mobile/ since $LAST"
else
  (cd mobile && npx -y eas-cli@latest update --branch preview --environment preview --platform android --message "$(git log -1 --pretty=%s)" --non-interactive)
  git rev-parse HEAD > .local-eas-update
fi
echo "Done. Check https://dash.cybertron.uz and https://app.cybertron.uz"
