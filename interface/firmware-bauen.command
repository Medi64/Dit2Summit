#!/bin/sh
# Übersetzt die Interface-Software für 5 V/16 MHz und legt sie in die App, die sie direkt auf den Pro Micro laden kann.
# Nach jeder Änderung an cw-interface-test/ nötig, test/flashen.test.js prüft das.
set -e
cd "$(dirname "$0")"
"${PIO:-$HOME/.platformio/penv/bin/pio}" run -e promicro_5V
cp .pio/build/promicro_5V/firmware.hex ../app/firmware/interface-5V-16MHz.hex
cp .pio/build/promicro_5V/firmware.hex interface-5V-16MHz.hex
cat cw-interface-test/*.h cw-interface-test/*.ino | shasum -a 256 | cut -c1-64 > ../app/firmware/quelle.sha256
echo "Fertig: app/firmware/interface-5V-16MHz.hex"
