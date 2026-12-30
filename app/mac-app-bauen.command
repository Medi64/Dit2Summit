#!/bin/sh
# Baut dist/Dit2Summit.app aus dem heruntergeladenen Electron in .electron/. Braucht weder Node noch Internet.
set -e
cd "$(dirname "$0")"
VERSION=45.8.2
ZIP="electron-v$VERSION-darwin-arm64.zip"
if [ ! -f ".electron/$ZIP" ]; then
  echo "Es fehlt .electron/$ZIP von https://github.com/electron/electron/releases/tag/v$VERSION"; exit 1
fi
(cd .electron && grep " \*$ZIP\$" SHASUMS256.txt | shasum -a 256 -c -)

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
ditto -xk ".electron/$ZIP" "$TMP"
APP="$TMP/Dit2Summit.app"
mv "$TMP/Electron.app" "$APP"
RES="$APP/Contents/Resources"
rm "$RES/default_app.asar"
mkdir "$RES/app"
cp -R index.html style.css icon.svg package.json js fonts electron firmware ../LICENSE "$RES/app/"
plutil -replace gebaut -string "$(date +%F)" "$RES/app/package.json" # Baudatum für den Reiter «Version»
cp "$TMP/LICENSE" "$TMP/LICENSES.chromium.html" "$RES/"

mkdir -p "$RES/app/interface/cw-interface-test" # Interface-Software zum Laden auf den Pro Micro
cp ../interface/platformio.ini ../LICENSE "$RES/app/interface/"
cp ../interface/cw-interface-test/*.ino ../interface/cw-interface-test/*.h "$RES/app/interface/cw-interface-test/"

mkdir "$TMP/icon.iconset"
sips -s format png -z 1024 1024 icon.svg --out "$TMP/icon.png" >/dev/null
for n in 16 32 128 256 512; do
  sips -z $n $n "$TMP/icon.png" --out "$TMP/icon.iconset/icon_${n}x$n.png" >/dev/null
  sips -z $((n * 2)) $((n * 2)) "$TMP/icon.png" --out "$TMP/icon.iconset/icon_${n}x$n@2x.png" >/dev/null
done
iconutil -c icns "$TMP/icon.iconset" -o "$RES/electron.icns"

mv "$APP/Contents/MacOS/Electron" "$APP/Contents/MacOS/Dit2Summit"
set_plist() { plutil -replace "$1" -string "$2" "$APP/Contents/Info.plist"; }
set_plist CFBundleExecutable Dit2Summit
set_plist CFBundleName Dit2Summit
set_plist CFBundleDisplayName Dit2Summit
set_plist CFBundleIdentifier ch.cw-trainer.app # bleibt, damit macOS die App wiedererkennt
set_plist CFBundleShortVersionString "$(plutil -extract version raw -o - package.json)"
set_plist CFBundleVersion "$(plutil -extract version raw -o - package.json)"
codesign --force --deep --sign - "$APP" 2>/dev/null
codesign --verify --deep --strict "$APP"

DIST="${DIST_DIR:-$(pwd)/dist}"
mkdir -p "$DIST"
rm -rf "$DIST/Dit2Summit.app"
mv "$APP" "$DIST/"
echo "Fertig: $DIST/Dit2Summit.app"
