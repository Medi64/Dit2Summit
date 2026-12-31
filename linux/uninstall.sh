#!/usr/bin/env bash
# Removes Dit2Summit after an installation with install.sh. Your practice data and settings stay.
# Usage: bash linux/uninstall.sh
set -euo pipefail

DATA=${XDG_DATA_HOME:-$HOME/.local/share}
TARGET=$DATA/Dit2Summit

if [ "$(id -u)" -eq 0 ]; then echo 'Please run this script as your normal user, without sudo.' >&2; exit 1; fi
if [ ! -f "$TARGET/resources/app/electron/main.js" ]; then
  echo "Dit2Summit is not installed in $TARGET. Nothing was removed." >&2
  exit 1
fi

rm -rf "$TARGET"
rm -f "$DATA/applications/dit2summit.desktop" "$DATA/icons/hicolor/scalable/apps/dit2summit.svg"
if command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database -q "$DATA/applications" || true; fi

echo 'Dit2Summit is removed.'
echo "Your settings and practice data are still in ${XDG_CONFIG_HOME:-$HOME/.config}/CW-Trainer. Delete that folder yourself if you no longer need it."
