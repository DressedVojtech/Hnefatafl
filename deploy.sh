#!/usr/bin/env bash
set -euo pipefail
cd ~/Hnefatafl

if grep -q "127.0.0.1:5051" proxy/nginx.conf; then
  TARGET="green"; PORT="5052"; COMPOSE="docker-compose.green.yml"; PROJ="hnefatafl-green"
  OLD_COMPOSE="docker-compose.blue.yml"; OLD_PROJ="hnefatafl-blue"
else
  TARGET="blue"; PORT="5051"; COMPOSE="docker-compose.blue.yml"; PROJ="hnefatafl-blue"
  OLD_COMPOSE="docker-compose.green.yml"; OLD_PROJ="hnefatafl-green"
fi

git pull
docker compose -f "$COMPOSE" -p "$PROJ" up -d --build

ready=0
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${PORT}/api/auth/me" || true)
  if [ "$code" = "200" ] || [ "$code" = "401" ]; then
    ready=1
    break
  fi
  sleep 1
done

if [ "$ready" -ne 1 ]; then
  echo "Error: $PROJ on port $PORT did not become ready in 30s; aborting switch." >&2
  exit 1
fi

tmp=$(mktemp)
sed "s/127.0.0.1:505[12]/127.0.0.1:${PORT}/g" proxy/nginx.conf > "$tmp"
cat "$tmp" > proxy/nginx.conf
rm -f "$tmp"

if docker exec hnefatafl-proxy cat /etc/nginx/nginx.conf | cmp -s proxy/nginx.conf -; then
  docker exec hnefatafl-proxy nginx -t
  docker exec hnefatafl-proxy nginx -s reload
else
  echo "Inode of proxy/nginx.conf changed (e.g. after git pull); restarting hnefatafl-proxy..."
  docker compose -f docker-compose.proxy.yml -p hnefatafl-proxy restart
fi

echo "Switched to $TARGET ($PORT). Old instance left running; stop later with:"
echo "  docker compose -f $OLD_COMPOSE -p $OLD_PROJ down"


# --- Auto-regenerate puzzles if generator changed ---
GEN_FILE="scripts/generate_puzzles.py"
HASH_FILE=".puzzles_gen.sha256"
if [ -f "$GEN_FILE" ]; then
  NEW_HASH=$(sha256sum "$GEN_FILE" | awk '{print $1}')
  OLD_HASH=$(cat "$HASH_FILE" 2>/dev/null || echo "")
  if [ "$NEW_HASH" != "$OLD_HASH" ]; then
    echo "==> Puzzle generator changed — resetting DB puzzles and regenerating 100..."
    CONTAINER=$(docker ps --format '{{.Names}}' | grep -E 'hnefatafl|blue|green' | head -n 1)
    if [ -n "$CONTAINER" ]; then
      docker exec "$CONTAINER" python3 -c "from web.db import get_db; c=get_db(); c.execute('DELETE FROM puzzles'); c.commit()"
      docker exec "$CONTAINER" python3 scripts/generate_puzzles.py --count 100
      echo "$NEW_HASH" > "$HASH_FILE"
    else
      echo "WARN: no running hnefatafl container found for puzzle regeneration"
    fi
  fi
fi
