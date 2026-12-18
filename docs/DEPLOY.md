# Deploying EduNIS to the shared VPS

Target: Ubuntu VPS, 2 vCPU, 1 GB RAM + 2 GB swap, already running its own Caddy (systemd), MongoDB and CTFd.

| Address | What it serves |
|---|---|
| `https://dash.cybertron.uz` | Web dashboard (administration, finance, teachers on a computer) |
| `https://app.cybertron.uz` | Mobile app in the browser (iPhone users); the Android APK talks to the same address |

How it fits on the small server:

- **No build on the server.** `npm ci` + TypeScript + Vite need 1.5–2 GB RAM. The image is built on a
  workstation and copied over by `deploy/ship.sh` (`docker save | ssh docker load`).
- **No second Caddy.** The server's Caddy already owns ports 80/443; `deploy/Caddyfile.host` adds two sites to it.
- **Memory cap.** `compose.server.yaml` limits the container (Postgres + API) to 640 MB and tunes Postgres
  for one school (`shared_buffers=96MB`, `max_connections=30`); Node's heap is capped at 256 MB.
- The container listens on `127.0.0.1:5173` only: the outside world reaches it through Caddy.

## 1. DNS / tunnel

Either two `A` records pointing at the server's IP (then Caddy, below), or a Cloudflare tunnel with two public
hostnames, both to `http://localhost:5173`: `dash.cybertron.uz` and `app.cybertron.uz`. The container tells
them apart by host name (`MOBILE_HOSTS`), so no other routing is needed.

## 2. Server, once

```bash
# Docker is already installed (dockerd is running). Check free disk: at least 20 GB for data and backups.
df -h /
sudo mkdir -p /opt/edunis && sudo chown "$USER" /opt/edunis
git clone <repository URL> /opt/edunis
cd /opt/edunis
cp .env.example .env
nano .env        # see below
chmod 600 .env
```

`.env` on the server:

```
COMPOSE_FILE=compose.yaml:compose.server.yaml
POSTGRES_PASSWORD=<openssl rand -base64 36>
SECRETS_KEY=<openssl rand -base64 36>   # set once, never change
```

Do not set `EDUNIS_BIND`: the default (`127.0.0.1`) keeps the app off the public network.

Caddy: append `deploy/Caddyfile.host` to `/etc/caddy/Caddyfile`, then

```bash
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

## 3. Ship a version (from the workstation)

Every change follows the same three steps, all on the workstation (Git Bash, in the Edunis folder):

```bash
git add -A && git commit -m "What changed"
git push
EDUNIS_SSH=ubuntu@80.225.243.175 EDUNIS_DIR=/home/ubuntu/Edunis/super-waffle deploy/ship.sh
```

`ship.sh` builds the image here, exports the mobile web app, backs up the server's database, copies both
over, runs `git pull` on the server and restarts the container. Nothing is built on the server (1 GB RAM is
too little). Database migrations (`apps/api/prisma/migrations`) run by themselves when the container starts.

- Web dashboard, API, `app.cybertron.uz`: live once `ship.sh` prints "Done" (about a minute of downtime).
- Android app: `ship.sh` sends changes in `mobile/` to installed apps with EAS Update (step 6); phones
  pick them up the next time the app is opened. A new APK is needed only for native changes (a new native
  package, permissions, icon or name, an Expo SDK upgrade): raise `version` in `mobile/app.json`, then
  `cd mobile && npx eas-cli build -p android --profile preview` and send the new link to users.
  Undo a bad update: `cd mobile && npx eas-cli update:republish --branch preview` (picks an earlier one).
- If something breaks, the backup taken a moment earlier is in `backups/` on the server.

## 4. First start: the owner admin

The database starts empty. Create the owner admin once:

```bash
cd /opt/edunis
docker compose exec -e ADMIN_PHONE=+998XXXXXXXXX -e ADMIN_PASSWORD='<at least 12 characters>' db \
  sh -c 'cd /app/apps/api && DATABASE_URL="postgresql://edunis:$POSTGRES_PASSWORD@127.0.0.1:5432/edunis" node dist/create-admin.js'
```

Or move the existing local database instead (remove the demo school first):
`pg_dump -Fc` locally, then `docker compose exec -T db pg_restore -U edunis -d edunis --clean --if-exists < file.dump`.

## 5. Backups

```bash
crontab -e
30 2 * * * /opt/edunis/deploy/backup.sh >> /var/log/edunis-backup.log 2>&1
```

Copy `/opt/edunis/backups` to a second place as well. Test a restore once.

## 6. Checks after each release

- `https://dash.cybertron.uz` signs in; `https://app.cybertron.uz` signs in as a teacher, a parent and a pupil.
- `docker stats --no-stream`: the EduNIS container stays well under 640 MB.
- `free -m`: MongoDB and CTFd still have room.
