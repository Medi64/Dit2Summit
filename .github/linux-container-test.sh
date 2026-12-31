#!/usr/bin/env bash
# Runs inside a container as root: installs the app the way the README describes it, starts it and removes it again.
set -euo pipefail
sed -n 's/^PRETTY_NAME=/System: /p' /etc/os-release

case $1 in
  mint)
    export DEBIAN_FRONTEND=noninteractive
    apt-get update
    apt-get install -y xvfb x11-utils imagemagick ./packages/*.deb ;;
  fedora) # first line as in the README, second line only for the test
    dnf install -y git unzip gtk3 nss alsa-lib mesa-libgbm xdg-utils
    dnf install -y xorg-x11-server-Xvfb xwininfo ImageMagick procps-ng util-linux ;;
  arch)
    pacman -Syu --noconfirm --needed git unzip gtk3 nss alsa-lib mesa xdg-utils
    pacman -S --noconfirm --needed xorg-server-xvfb xorg-xwininfo imagemagick procps-ng ;;
esac
useradd --create-home tester

if [ "$1" = mint ]; then
  bash .github/linux-start-test.sh /opt/Dit2Summit/dit2summit
  apt-get remove -y dit2summit
  test ! -e /opt/Dit2Summit
else
  cp -R /repo /home/tester/Dit2Summit
  chown -R tester: /home/tester/Dit2Summit
  as_tester() { runuser -u tester -- env HOME=/home/tester "$@"; }
  as_tester bash /home/tester/Dit2Summit/linux/install.sh
  bash .github/linux-start-test.sh /home/tester/.local/share/Dit2Summit/dit2summit
  as_tester bash /home/tester/Dit2Summit/linux/install.sh # a second time, like an update
  as_tester bash /home/tester/Dit2Summit/linux/uninstall.sh
  test ! -e /home/tester/.local/share/Dit2Summit
  test ! -e /home/tester/.local/share/applications/dit2summit.desktop
fi
test -d /home/tester/.config/CW-Trainer # settings and practice data stay
echo 'Installing, starting and removing worked.'
