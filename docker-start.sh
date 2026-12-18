#!/usr/bin/env bash
set -Eeuo pipefail
pg_pid=
app_pid=
cleanup() {
  trap - EXIT TERM INT
  if [[ -n "$app_pid" ]]; then kill -TERM "$app_pid" 2>/dev/null || true; wait "$app_pid" || true; fi
  if [[ -n "$pg_pid" ]]; then kill -INT "$pg_pid" 2>/dev/null || true; wait "$pg_pid" || true; fi
}
trap cleanup EXIT
trap 'exit 0' TERM INT
# PG_EXTRA_ARGS: server-specific tuning, e.g. "-c shared_buffers=96MB -c max_connections=30".
# shellcheck disable=SC2086
docker-entrypoint.sh postgres -c listen_addresses=127.0.0.1 ${PG_EXTRA_ARGS:-} &
pg_pid=$!
until pg_isready -q -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"; do
  kill -0 "$pg_pid" || exit 1
  sleep 1
done
export DATABASE_URL="$(node -e 'const e=process.env; console.log("postgresql://"+encodeURIComponent(e.POSTGRES_USER)+":"+encodeURIComponent(e.POSTGRES_PASSWORD)+"@127.0.0.1:5432/"+encodeURIComponent(e.POSTGRES_DB))')"
gosu nobody /app/node_modules/.bin/prisma migrate deploy
gosu nobody node dist/main.js &
app_pid=$!
wait -n "$pg_pid" "$app_pid"
exit 1
