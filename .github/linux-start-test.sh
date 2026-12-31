#!/usr/bin/env bash
# Starts the installed app as the user "tester" on an invisible screen and checks window and sandbox. Runs as root.
# Usage: bash linux-start-test.sh /path/to/dit2summit
set -euo pipefail
PROGRAM=$1
mkdir -p shots
export DISPLAY=:99
Xvfb :99 -screen 0 1400x960x24 -nolisten tcp >/dev/null 2>&1 &
sleep 3

# A clean environment: otherwise the app would inherit folders such as XDG_CONFIG_HOME from the user that runs the test
runuser -u tester -- env -i HOME=/home/tester USER=tester PATH=/usr/bin:/bin LANG=C.UTF-8 DISPLAY=:99 "$PROGRAM" >app.log 2>&1 &
sleep 10; import -window root shots/after-10-seconds.png
sleep 25; import -window root shots/after-35-seconds.png

fail() { echo "FAILED: $1"; tail -n 40 app.log; exit 1; }
main=$(pgrep -u tester -o -f "^$PROGRAM") || fail 'The app is not running.'
xwininfo -root -tree | grep -F '"Dit2Summit"' || fail 'There is no window named Dit2Summit.'
page=$(pgrep -u tester -f -- '--type=renderer' | head -n 1)
[ -n "$page" ] || fail 'The page inside the window is not running.'

# The sandbox: no switch that turns it off, a filter for system calls (2), and a namespace of its own
if pgrep -u tester -f -- '--no-sandbox' >/dev/null; then fail 'The app runs without a sandbox.'; fi
grep -q '^Seccomp:[[:space:]]*2$' "/proc/$page/status" || fail 'The page has no filter for system calls.'
[ "$(readlink "/proc/$page/ns/pid")" != "$(readlink "/proc/$main/ns/pid")" ] || fail 'The page has no namespace of its own.'

echo 'The app started, shows its window and runs in its sandbox. Key, interface and sound were not tested.'
pkill -u tester -f "^$PROGRAM" || true
sleep 3
