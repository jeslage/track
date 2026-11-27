#!/usr/bin/env bash
# The dashboard dev server in login (accounts) mode: `bun run dev:dashboard:login`.
#
# It runs against the *server* database, never your real local one: accounts turn a database into a server's (the first
# account adopts its entries), so your own track.db stays a plain local file.
#
# Settings (all optional, from the environment):
#   TRACK_DB           the server database           (default ~/.local/share/track-server/track.db)
#   TRACK_SECRET_FILE  where the auth secret is kept  (default ~/.config/track-server.secret; made on first run)
#   PORT               the port, also in the address  (default 3001)
#   BETTER_AUTH_URL    the public address             (default http://localhost:$PORT; must match what you open)
set -euo pipefail

cd "$(dirname "$0")/.."
port="${PORT:-3001}"
server_db="${TRACK_DB:-$HOME/.local/share/track-server/track.db}"
real_db="${XDG_DATA_HOME:-$HOME/.local/share}/track/track.db"
secret_file="${TRACK_SECRET_FILE:-$HOME/.config/track-server.secret}"

if [ "$server_db" = "$real_db" ]; then
  echo "Refusing to run login mode on your real local database ($real_db)." >&2
  echo "That would turn it into a server database. Use another TRACK_DB (the default is fine)." >&2
  exit 1
fi

mkdir -p "$(dirname "$server_db")" "$(dirname "$secret_file")"
if [ ! -s "$secret_file" ]; then
  umask 077
  openssl rand -hex 32 > "$secret_file"
  echo "Made a new auth secret in $secret_file (keep it: changing it logs everyone out)."
fi

echo "Login mode: database $server_db, address ${BETTER_AUTH_URL:-http://localhost:$port}"
cd apps/dashboard
# One mode at a time: a shared token would clash with accounts.
exec env -u TRACK_SERVER_TOKEN \
  TRACK_DB="$server_db" \
  BETTER_AUTH_SECRET="$(cat "$secret_file")" \
  BETTER_AUTH_URL="${BETTER_AUTH_URL:-http://localhost:$port}" \
  bun --bun next dev -p "$port"
