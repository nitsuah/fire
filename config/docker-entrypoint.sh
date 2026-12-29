#!/bin/sh
# Runs the app as an unprivileged user that can still write the data folder.
#
# The image itself runs as `node`. Compose mounts the project folder over /app
# and starts this script as root so it can switch to that folder's owner,
# taking over any data/ files an earlier root container wrote.
set -eu

[ "$(id -u)" = 0 ] || exec "$@"

data="${FIRE_DATA_DIR:-/app/data}"
owner="$(stat -c %u /app)"
group="$(stat -c %g /app)"
mkdir -p "$data"

if [ "$owner" != 0 ]; then
    chown -R -h "$owner:$group" "$data"
    export HOME=/tmp
    exec su-exec "$owner:$group" "$@"
fi

# /app reports root: Docker Desktop, rootless Docker or a root-owned checkout.
# Use `node` if it can really write the data, otherwise stay as we are.
if su-exec node sh -c 'p="$1/.write-probe"; touch "$p" && rm "$p" &&
    { [ ! -e "$1/db.json" ] || [ -w "$1/db.json" ]; }' sh "$data" 2>/dev/null; then
    export HOME=/home/node
    exec su-exec node "$@"
fi
echo "fire: only root can write $data here, so the app is running as root." >&2
exec "$@"
