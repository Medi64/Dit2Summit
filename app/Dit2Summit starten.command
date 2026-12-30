#!/bin/sh
# Startet Dit2Summit in einem eigenen Fenster von Google Chrome.
# Vorläufig, bis es eine eigene App gibt. Alles läuft auf diesem Rechner, ohne Internet.
cd "$(dirname "$0")" || exit 1
PORT=8437
URL="http://localhost:$PORT/"
if ! curl -s "$URL" | grep -q "<title>Dit2Summit"; then
  python3 server.py "$PORT" >/dev/null 2>&1 &
  SERVER=$!
  trap 'kill $SERVER' EXIT INT TERM HUP
  sleep 1
fi
open -na "Google Chrome" --args --app="$URL"
[ -n "$SERVER" ] || exit 0
echo "Dit2Summit läuft. Dieses Fenster offen lassen und am Schluss schliessen."
wait "$SERVER"
