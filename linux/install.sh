#!/usr/bin/env bash
# Installs Dit2Summit for the current user on Linux systems without .deb packages, such as Fedora or Arch.
# On Debian, Ubuntu and Linux Mint, use the .deb package from the release page instead.
#
# Usage: bash linux/install.sh
#
# Nothing is compiled. The script downloads Electron, checks it, and puts the app next to it in your home folder.
# It needs no administrator rights. Remove everything again with: bash linux/uninstall.sh
#
# ELECTRON_ZIP=/path/to/electron-v….zip uses a file that you downloaded yourself. It is checked as well.
set -euo pipefail

ELECTRON=45.8.2
SHA256_x64=fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3
SHA256_arm64=95495383472fad0dd0ad369db46ec53b59ec74b47ce44efc3f67011b8b31eecc

SOURCE=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
TARGET=$DATA/Dit2Summit

say() { echo; printf '%s\n' "$@"; }
stop() { say "$@" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

# ---- Checks before anything is changed ----

[ "$(uname -s)" = Linux ] || stop 'This script is for Linux only.'
[ "$(id -u)" -ne 0 ] || stop 'Please run this script as your normal user, without sudo.'
[ -f "$SOURCE/app/electron/main.js" ] && [ -d "$SOURCE/interface" ] || stop 'Please keep this script in the "linux" folder of the complete repository.'
[ ! -e /opt/Dit2Summit ] || stop 'Dit2Summit is already installed as a package in /opt/Dit2Summit. Remove that package first.'
if [ -e "$TARGET" ] && [ ! -f "$TARGET/resources/app/electron/main.js" ]; then
  stop "$TARGET exists, but does not look like Dit2Summit. Nothing was changed."
fi
for tool in sha256sum ldd unshare; do have "$tool" || stop "The program \"$tool\" is missing. Please install it with your package manager."; done
have unzip || have bsdtar || stop 'Please install "unzip" with your package manager.'

case $(uname -m) in
  x86_64) CPU=x64; SHA256=$SHA256_x64 ;;
  aarch64) CPU=arm64; SHA256=$SHA256_arm64; echo 'Note: Dit2Summit is untested on ARM computers such as the Raspberry Pi.' ;;
  *) stop "There is no Electron $ELECTRON for this processor: $(uname -m)" ;;
esac

# The app shows its pages in a sandbox. Without administrator rights, that needs user namespaces.
unshare --user --map-root-user true 2>/dev/null || stop \
  'Your system does not allow user namespaces for normal programs. The sandbox of the app needs them, so it would not start.' \
  'On Debian, Ubuntu and Linux Mint, install the .deb package from the release page. It takes care of this.' \
  'On other systems, look for "unprivileged user namespaces" in the documentation of your distribution.' \
  'Nothing was installed.'

# ---- Download and check Electron ----

mkdir -p "$DATA"
WORK=$(mktemp -d "$DATA/.dit2summit-install.XXXXXX")
trap 'rm -rf "$WORK"' EXIT

FILE=electron-v$ELECTRON-linux-$CPU.zip
ZIP=${ELECTRON_ZIP:-$WORK/$FILE}
if [ -z "${ELECTRON_ZIP:-}" ]; then
  URL=https://github.com/electron/electron/releases/download/v$ELECTRON/$FILE
  echo "Downloading Electron $ELECTRON (about 125 MB) ..."
  if have curl; then curl -fL --retry 3 --progress-bar -o "$ZIP" "$URL"
  elif have wget; then wget -O "$ZIP" "$URL"
  else stop 'Please install "curl" with your package manager.'; fi || stop 'The download failed. Nothing was installed.'
fi
echo "$SHA256  $ZIP" | sha256sum --check --status || stop "The checksum of $FILE is wrong. Nothing was installed."

NEW=$WORK/Dit2Summit
mkdir "$NEW"
if have unzip; then unzip -q "$ZIP" -d "$NEW"; else bsdtar -xf "$ZIP" -C "$NEW"; fi

# ---- Put the app together ----

mv "$NEW/electron" "$NEW/dit2summit"
rm -f "$NEW/resources/default_app.asar"
APP=$NEW/resources/app
mkdir -p "$APP/interface/cw-interface-test"
for entry in index.html style.css icon.svg js fonts electron firmware; do cp -R "$SOURCE/app/$entry" "$APP/"; done
cp "$SOURCE/LICENSE" "$APP/"
cp "$SOURCE/interface/platformio.ini" "$SOURCE/LICENSE" "$APP/interface/"
cp "$SOURCE"/interface/cw-interface-test/*.ino "$SOURCE"/interface/cw-interface-test/*.h "$APP/interface/cw-interface-test/"
awk -v day="$(date +%Y-%m-%d)" '/^  "main": / { print $0 ","; print "  \"desktopName\": \"dit2summit.desktop\","; print "  \"gebaut\": \"" day "\""; next } { print }' \
  "$SOURCE/app/package.json" > "$APP/package.json"
grep -q '"desktopName"' "$APP/package.json" || stop 'app/package.json looks different than expected. Nothing was installed.'

missing=$(ldd "$NEW/dit2summit" | awk '/not found/ { print "  " $1 }' | sort -u)
if [ -n "$missing" ]; then
  stop 'Your system lacks these libraries:' "$missing" \
    'Fedora: sudo dnf install gtk3 nss alsa-lib mesa-libgbm xdg-utils' \
    'Arch:   sudo pacman -S --needed gtk3 nss alsa-lib mesa xdg-utils' \
    'Then run this script again. Nothing was installed.'
fi

# ---- Install ----

if [ -e "$TARGET" ]; then mv "$TARGET" "$WORK/old"; fi
mv "$NEW" "$TARGET"

mkdir -p "$DATA/applications" "$DATA/icons/hicolor/scalable/apps"
cp "$SOURCE/app/icon.svg" "$DATA/icons/hicolor/scalable/apps/dit2summit.svg"
cat > "$DATA/applications/dit2summit.desktop" <<END
[Desktop Entry]
Type=Application
Name=Dit2Summit
Comment=CW trainer for SOTA and POTA
Comment[de]=CW-Trainer für SOTA und POTA
Comment[fr]=Entraînement CW pour SOTA et POTA
Exec="$TARGET/dit2summit"
Icon=dit2summit
Terminal=false
Categories=Education;HamRadio;
StartupWMClass=dit2summit
END
if have update-desktop-database; then update-desktop-database -q "$DATA/applications" || true; fi

version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' "$SOURCE/app/package.json")
say "Dit2Summit $version is installed. You find it in your start menu, or start it with:" "  \"$TARGET/dit2summit\""

# The group that may use the serial port has different names: dialout on Fedora and openSUSE, uucp on Arch
group=$(cat /usr/lib/udev/rules.d/50-udev-default.rules /lib/udev/rules.d/50-udev-default.rules 2>/dev/null | sed -n 's/^KERNEL=="tty\[A-Z\].*GROUP="\([a-z]*\)".*/\1/p' | head -n 1) || true
if ! id -nG | tr ' ' '\n' | grep -qx "${group:-dialout}"; then
  say 'To load the interface software onto the Pro Micro, your user needs access to the serial port.' \
    'Run this once and then restart the computer:' "  sudo usermod -aG ${group:-dialout} \$USER"
fi
