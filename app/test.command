#!/bin/sh
# Prüft den Kern der App. Nimmt node, falls vorhanden, sonst die Laufzeit aus VS Code.
cd "$(dirname "$0")" || exit 1
if command -v node >/dev/null; then exec node --test test/*.test.js; fi
ELECTRON_RUN_AS_NODE=1 exec "/Applications/Visual Studio Code.app/Contents/MacOS/Code" --test test/*.test.js
