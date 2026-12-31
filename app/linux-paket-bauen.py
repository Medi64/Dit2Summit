#!/usr/bin/env python3
"""Baut dist/dit2summit_<Version>_<amd64|arm64>.deb und ein .tar.gz aus dem heruntergeladenen Electron in .electron/.

Aufruf (Mac oder Linux): python3 linux-paket-bauen.py x64   (PC)
                         python3 linux-paket-bauen.py arm64 (Raspberry Pi mit 64-Bit-System)
"""
import hashlib, io, json, os, subprocess, sys, tarfile, tempfile, time, zipfile
from pathlib import Path

VERSION = '45.8.2'
HERE = Path(__file__).resolve().parent
ELECTRON = Path(os.environ.get('ELECTRON_DIR', HERE / '.electron'))
DIST = Path(os.environ.get('DIST_DIR', HERE / 'dist'))
FILES = ['index.html', 'style.css', 'icon.svg', 'js', 'fonts', 'electron', 'firmware']
TARGET = 'opt/Dit2Summit'

DEPENDS = ('libasound2t64 | libasound2, libgtk-3-0t64 | libgtk-3-0, libnss3, libxss1, libxtst6, libgbm1, '
           'libdrm2, libatspi2.0-0t64 | libatspi2.0-0, libxkbcommon0, xdg-utils')
DESKTOP = f"""[Desktop Entry]
Type=Application
Name=Dit2Summit
Comment=CW trainer for SOTA and POTA
Comment[de]=CW-Trainer für SOTA und POTA
Comment[fr]=Entraînement CW pour SOTA et POTA
Exec=/{TARGET}/dit2summit
Icon=dit2summit
Terminal=false
Categories=Education;HamRadio;
StartupWMClass=dit2summit
"""
# Ubuntu ab 24.04 erlaubt den Schutzmechanismus von Electron nur Programmen mit einem solchen Profil.
APPARMOR = f"""abi <abi/4.0>,
include <tunables/global>

profile dit2summit "/{TARGET}/dit2summit" flags=(unconfined) {{
  userns,
  include if exists <local/dit2summit>
}}
"""
POSTINST = f"""#!/bin/sh
set -e
# Das Profil nur einrichten, wenn dieses AppArmor es versteht (ab Version 4)
if [ "$1" = configure ] && command -v apparmor_parser >/dev/null 2>&1; then
  if apparmor_parser --skip-kernel-load --skip-cache /{TARGET}/apparmor-profil >/dev/null 2>&1; then
    cp /{TARGET}/apparmor-profil /etc/apparmor.d/dit2summit
    apparmor_parser --replace --skip-cache /etc/apparmor.d/dit2summit >/dev/null 2>&1 || true
  fi
fi
"""
POSTRM = """#!/bin/sh
set -e
if [ "$1" = remove ] || [ "$1" = purge ]; then
  if [ -f /etc/apparmor.d/dit2summit ]; then
    apparmor_parser --remove /etc/apparmor.d/dit2summit >/dev/null 2>&1 || true
    rm -f /etc/apparmor.d/dit2summit
  fi
fi
"""


def electron_files(archive):
    """Dateien aus dem Electron-Paket mit ihren Rechten, nach Prüfung der Summe"""
    sums = dict(reversed(line.split(' *')) for line in (ELECTRON / 'SHASUMS256.txt').read_text().splitlines())
    if hashlib.sha256(archive.read_bytes()).hexdigest() != sums.get(archive.name):
        sys.exit(f'Die Prüfsumme von {archive.name} stimmt nicht.')
    with zipfile.ZipFile(archive) as z:
        for info in z.infolist():
            if info.is_dir() or info.filename == 'resources/default_app.asar':
                continue
            executable = (info.external_attr >> 16) & 0o111
            name = 'dit2summit' if info.filename == 'electron' else info.filename
            yield name, z.read(info), 0o755 if executable else 0o644


def app_files():
    for entry in FILES:
        root = HERE / entry
        for path in [root] if root.is_file() else sorted(p for p in root.rglob('*') if p.is_file() and p.name != '.DS_Store'):
            yield f'resources/app/{path.relative_to(HERE)}', path.read_bytes(), 0o644
    yield 'resources/app/LICENSE', (HERE.parent / 'LICENSE').read_bytes(), 0o644
    software = HERE.parent / 'interface'
    for path in [software / 'platformio.ini', HERE.parent / 'LICENSE']:
        yield f'resources/app/interface/{path.name}', path.read_bytes(), 0o644
    for path in sorted(p for p in (software / 'cw-interface-test').iterdir() if p.suffix in ('.ino', '.h')):
        yield f'resources/app/interface/cw-interface-test/{path.name}', path.read_bytes(), 0o644
    package = json.loads((HERE / 'package.json').read_text())
    package['desktopName'] = 'dit2summit.desktop'
    package['gebaut'] = time.strftime('%Y-%m-%d')  # Baudatum für den Reiter «Version»
    yield 'resources/app/package.json', json.dumps(package, ensure_ascii=False, indent=2).encode(), 0o644


def tar(files, mode):
    """Alles gehört root, Ordner werden mit angelegt"""
    out, made, now = io.BytesIO(), set(), int(time.time())
    options = {'preset': 3} if mode == 'w:xz' else {}
    with tarfile.open(fileobj=out, mode=mode, format=tarfile.GNU_FORMAT, **options) as t:
        for name, data, rights in files:
            for parent in reversed(Path(name).parents):
                if str(parent) not in made and str(parent) != '.':
                    made.add(str(parent))
                    folder = tarfile.TarInfo(f'./{parent}')
                    folder.type, folder.mode, folder.mtime = tarfile.DIRTYPE, 0o755, now
                    folder.uname = folder.gname = 'root'
                    t.addfile(folder)
            info = tarfile.TarInfo(f'./{name}')
            info.size, info.mode, info.mtime = len(data), rights, now
            info.uname = info.gname = 'root'
            t.addfile(info, io.BytesIO(data))
    return out.getvalue()


def ar(members):
    out = b'!<arch>\n'
    for name, data in members:
        out += f'{name:<16}{int(time.time()):<12}{0:<6}{0:<6}{"100644":<8}{len(data):<10}`\n'.encode() + data + b'\n' * (len(data) % 2)
    return out


def icon(size):
    with tempfile.TemporaryDirectory() as tmp:
        png = f'{tmp}/icon.png'
        svg = str(HERE / 'icon.svg')
        mac = ['sips', '-s', 'format', 'png', '-z', str(size), str(size), svg, '--out', png]
        linux = ['rsvg-convert', '-w', str(size), '-h', str(size), svg, '-o', png]  # Paket librsvg2-bin
        subprocess.run(mac if sys.platform == 'darwin' else linux, check=True, stdout=subprocess.DEVNULL)
        return Path(png).read_bytes()


def main():
    cpu = sys.argv[1] if len(sys.argv) == 2 else ''
    debian = {'x64': 'amd64', 'arm64': 'arm64'}.get(cpu) or sys.exit(__doc__)
    archive = ELECTRON / f'electron-v{VERSION}-linux-{cpu}.zip'
    if not archive.exists():
        sys.exit(f'Es fehlt .electron/{archive.name} von https://github.com/electron/electron/releases/tag/v{VERSION}')
    version = json.loads((HERE / 'package.json').read_text())['version']
    program = [*electron_files(archive), *app_files()]
    size = sum(len(data) for _, data, _ in program) // 1024
    DIST.mkdir(exist_ok=True)

    installed = [(f'{TARGET}/{name}', data, 0o4755 if name == 'chrome-sandbox' else rights) for name, data, rights in program]
    installed += [
        (f'{TARGET}/apparmor-profil', APPARMOR.encode(), 0o644),
        ('usr/share/applications/dit2summit.desktop', DESKTOP.encode(), 0o644),
        ('usr/share/icons/hicolor/256x256/apps/dit2summit.png', icon(256), 0o644),
        ('usr/share/icons/hicolor/scalable/apps/dit2summit.svg', (HERE / 'icon.svg').read_bytes(), 0o644),
    ]
    control = f"""Package: dit2summit
Version: {version}
Architecture: {debian}
Maintainer: René HB9HGW
Installed-Size: {size}
Depends: {DEPENDS}
Section: hamradio
Priority: optional
Description: CW trainer for SOTA and POTA
 Copy callsigns, send them back with your Morse key and practice whole
 activations. Works without internet.
"""
    deb = DIST / f'dit2summit_{version}_{debian}.deb'
    deb.write_bytes(ar([
        ('debian-binary', b'2.0\n'),
        ('control.tar.xz', tar([('control', control.encode(), 0o644), ('postinst', POSTINST.encode(), 0o755), ('postrm', POSTRM.encode(), 0o755)], 'w:xz')),
        ('data.tar.xz', tar(installed, 'w:xz')),
    ]))
    folder = f'Dit2Summit-{version}-linux-{cpu}'
    portable = DIST / f'{folder}.tar.gz'
    portable.write_bytes(tar([(f'{folder}/{name}', data, rights) for name, data, rights in program], 'w:gz'))
    for path in (deb, portable):
        print(f'Fertig: {path} ({path.stat().st_size / 1e6:.0f} MB)')


if __name__ == '__main__':
    main()
