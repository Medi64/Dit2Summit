#!/usr/bin/env python3
"""Baut dist/Dit2Summit-<Version>-windows-x64.zip aus dem heruntergeladenen Electron in .electron/.

Aufruf auf dem Mac: python3 windows-paket-bauen.py
Name, Version und Symbol trägt das Bauprogramm selbst in die .exe ein, dafür braucht es kein Windows.
"""
import importlib.util, json, struct, sys, zipfile, zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('linux', HERE / 'linux-paket-bauen.py')
linux = importlib.util.module_from_spec(spec)
spec.loader.exec_module(linux)

ICON, GROUP, VERSION_INFO = 3, 14, 16 # Arten von Ressourcen in einer .exe
LANGUAGE = 1033
SIZES = [16, 24, 32, 48, 64, 256]


# ---- Ressourcen einer .exe ----

class Exe:
    """Liest und ersetzt die Ressourcen einer Windows-Datei (PE, 32 oder 64 Bit)"""
    def __init__(self, data):
        self.data = bytearray(data)
        pe = self.u32(0x3c)
        if data[:2] != b'MZ' or data[pe:pe + 4] != b'PE\0\0':
            sys.exit('Das ist keine Windows-Datei.')
        count, size = self.u16(pe + 6), self.u16(pe + 20)
        optional = pe + 24
        self.checksum = optional + 64
        self.folders = optional + (112 if self.u16(optional) == 0x20b else 96)
        self.align = self.u32(optional + 32), self.u32(optional + 36)
        self.image_size = optional + 56
        self.sections = [optional + size + 40 * i for i in range(count)]
        start = self.u32(self.folders + 16)
        self.section = next(s for s in self.sections if self.u32(s + 12) == start)

    def u16(self, at): return struct.unpack_from('<H', self.data, at)[0]
    def u32(self, at): return struct.unpack_from('<I', self.data, at)[0]
    def put(self, at, value): struct.pack_into('<I', self.data, at, value)

    def resources(self):
        """{(Art, Name, Sprache): Daten}, Namen sind Zahlen oder Texte"""
        base, start = self.u32(self.section + 20), self.u32(self.section + 12)
        found = {}

        def walk(at, path):
            for i in range(self.u16(at + 12) + self.u16(at + 14)):
                key, to = self.u32(at + 16 + 8 * i), self.u32(at + 20 + 8 * i)
                if key & 0x80000000:
                    text = base + (key & 0x7fffffff)
                    key = self.data[text + 2:text + 2 + 2 * self.u16(text)].decode('utf-16-le')
                if to & 0x80000000:
                    walk(base + (to & 0x7fffffff), (*path, key))
                else:
                    from_, size = self.u32(base + to) - start + base, self.u32(base + to + 4)
                    found[(*path, key)] = bytes(self.data[from_:from_ + size])
        walk(base, ())
        return found

    def replace(self, resources):
        start = self.u32(self.section + 12)
        block = pack(resources, start)
        room, file_room = self.u32(self.section + 8), self.u32(self.section + 16)
        unit, file_unit = self.align
        up = lambda n, to: -(-n // to) * to
        base = self.u32(self.section + 20)
        new_file = up(len(block), file_unit)
        shift, file_shift = up(len(block), unit) - up(room, unit), new_file - file_room
        self.data[base:base + file_room] = block.ljust(new_file, b'\0')
        self.put(self.section + 8, len(block))
        self.put(self.section + 16, new_file)
        self.put(self.folders + 20, len(block))
        # Danach darf nur noch .reloc kommen. Dorthin zeigt einzig das Verzeichnis im Kopf, darum lässt es sich verschieben.
        for section in self.sections:
            if self.u32(section + 12) <= start:
                continue
            if self.data[section:section + 8].rstrip(b'\0') != b'.reloc':
                sys.exit('Unerwarteter Aufbau der .exe')
            self.put(section + 12, self.u32(section + 12) + shift)
            self.put(section + 20, self.u32(section + 20) + file_shift)
            self.put(self.folders + 40, self.u32(section + 12))
        self.put(self.image_size, self.u32(self.image_size) + shift)
        if self.u32(self.folders + 32):
            sys.exit('Die .exe ist signiert, die Signatur wäre danach ungültig.')
        self.put(self.checksum, 0) # nur bei Treibern geprüft
        return bytes(self.data)


def pack(resources, start):
    """Baut den Abschnitt .rsrc: Verzeichnisse, Namen, Einträge, Daten"""
    tree = {}
    for (kind, name, language), data in resources.items():
        tree.setdefault(kind, {}).setdefault(name, {})[language] = data
    order = lambda folder: sorted(folder.items(), key=lambda e: (isinstance(e[0], int), e[0])) # zuerst Texte, dann Zahlen
    folders, queue = [], [tree]
    while queue: # Verzeichnisse der Reihe nach, Ebene um Ebene
        folder = queue.pop(0)
        folders.append(folder)
        queue += [child for _, child in order(folder) if isinstance(child, dict)]
    place, at = {}, 0
    for folder in folders:
        place[id(folder)] = at
        at += 16 + 8 * len(folder)
    names, texts = {}, b''
    for folder in folders:
        for key in folder:
            if isinstance(key, str) and key not in names:
                names[key] = at + len(texts)
                texts += struct.pack('<H', len(key.encode('utf-16-le')) // 2) + key.encode('utf-16-le')
    texts += b'\0' * (-(at + len(texts)) % 4)
    entry = at + len(texts)
    data_at = entry + 16 * len(resources)
    head, entries, blob = b'', b'', b''
    for folder in folders:
        text = sum(isinstance(key, str) for key in folder)
        head += struct.pack('<IIHHHH', 0, 0, 0, 0, text, len(folder) - text)
        for key, child in order(folder):
            key = 0x80000000 | names[key] if isinstance(key, str) else key
            if isinstance(child, dict):
                head += struct.pack('<II', key, 0x80000000 | place[id(child)])
                continue
            head += struct.pack('<II', key, entry + len(entries))
            blob += b'\0' * (-(data_at + len(blob)) % 8)
            entries += struct.pack('<IIII', start + data_at + len(blob), len(child), 0, 0)
            blob += child
    return head + texts + entries + blob


def version_info(version):
    numbers = [*map(int, version.split('.')), 0]
    texts = {'CompanyName': 'René HB9HGW', 'FileDescription': 'Dit2Summit', 'FileVersion': version, 'InternalName': 'Dit2Summit',
             'LegalCopyright': 'MIT License', 'OriginalFilename': 'Dit2Summit.exe', 'ProductName': 'Dit2Summit', 'ProductVersion': version}

    def node(key, value=b'', children=(), text=False):
        fill = lambda b: b + b'\0' * (-len(b) % 4)
        body = fill(b'\0' * 6 + (key + '\0').encode('utf-16-le')) + value
        for child in children:
            body = fill(body) + child
        return struct.pack('<HHH', len(body), len(value) // 2 if text else len(value), int(text)) + body[6:]

    high, low = numbers[0] << 16 | numbers[1], numbers[2] << 16 | numbers[3]
    fixed = struct.pack('<13I', 0xfeef04bd, 0x10000, high, low, high, low, 0x3f, 0, 0x40004, 1, 0, 0, 0)
    strings = [node(k, (v + '\0').encode('utf-16-le'), text=True) for k, v in texts.items()]
    return node('VS_VERSION_INFO', fixed, [
        node('StringFileInfo', children=[node('040904b0', children=strings, text=True)], text=True),
        node('VarFileInfo', children=[node('Translation', struct.pack('<HH', LANGUAGE, 1200))], text=True)])


# ---- Symbol ----

def pixels(png):
    """Zeilen eines PNG mit 8 Bit je Farbe als RGBA"""
    at, packed = 8, b''
    while at < len(png):
        size, kind = struct.unpack_from('>I4s', png, at)
        body = png[at + 8:at + 8 + size]
        if kind == b'IHDR':
            width, _, depth, colour, _, _, woven = struct.unpack('>IIBBBBB', body)
            if (depth, colour, woven) != (8, 6, 0):
                sys.exit('Das Symbol hat ein unerwartetes Format.')
        packed += body if kind == b'IDAT' else b''
        at += 12 + size
    raw, row, rows = zlib.decompress(packed), bytearray(4 * width), []
    for y in range(0, len(raw), 4 * width + 1):
        line = bytearray(raw[y + 1:y + 1 + 4 * width])
        for i in range(len(line)):
            left, up, corner = line[i - 4] if i > 3 else 0, row[i], row[i - 4] if i > 3 else 0
            guess = min((left, up, corner), key=lambda v: abs(left + up - corner - v))
            line[i] = (line[i] + (0, left, up, (left + up) // 2, guess)[raw[y]]) & 255
        rows.append(line)
        row = line
    return rows


def icons():
    """(Grösse, Daten) je Grösse. Kleine Bilder als Bitmap, das grosse als PNG, wie es Windows erwartet."""
    for size in SIZES:
        png = linux.icon(size)
        if size == 256:
            yield size, png
            continue
        rows = pixels(png)
        colours = b''.join(bytes(v for x in range(size) for v in (r[4 * x + 2], r[4 * x + 1], r[4 * x], r[4 * x + 3])) for r in reversed(rows))
        mask = b'\0' * (-(-size // 32) * 4 * size)
        yield size, struct.pack('<IiiHHIIiiII', 40, size, 2 * size, 1, 32, 0, len(colours) + len(mask), 0, 0, 0, 0) + colours + mask


def branded(exe, version):
    """electron.exe mit unserem Symbol, Namen und unserer Version"""
    exe = Exe(exe)
    old = exe.resources()
    new = {key: data for key, data in old.items() if key[0] not in (ICON, GROUP, VERSION_INFO)}
    images = list(icons())
    for number, (_, data) in enumerate(images, 1):
        new[(ICON, number, LANGUAGE)] = data
    group = struct.pack('<HHH', 0, 1, len(images)) + b''.join(struct.pack('<BBBBHHIH', size % 256, size % 256, 0, 0, 1, 32, len(data), number) for number, (size, data) in enumerate(images, 1))
    for key in [key for key in old if key[0] == GROUP] or [(GROUP, 1, LANGUAGE)]:
        new[key] = group
    new[(VERSION_INFO, 1, LANGUAGE)] = version_info(version)
    return exe.replace(new)


def main():
    archive = linux.ELECTRON / f'electron-v{linux.VERSION}-win32-x64.zip'
    if not archive.exists():
        sys.exit(f'Es fehlt .electron/{archive.name} von https://github.com/electron/electron/releases/tag/v{linux.VERSION}')
    version = json.loads((HERE / 'package.json').read_text())['version']
    folder = f'Dit2Summit-{version}-windows-x64'
    target = linux.DIST / f'{folder}.zip'
    linux.DIST.mkdir(exist_ok=True)
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, data, _ in [*linux.electron_files(archive), *linux.app_files()]:
            if name == 'electron.exe':
                name, data = 'Dit2Summit.exe', branded(data, version)
            z.writestr(f'{folder}/{name}', data)
        z.writestr(f'{folder}/Windows-Test.txt', (HERE / 'windows-test.txt').read_text().replace('\n', '\r\n').encode('utf-8-sig'))
    print(f'Fertig: {target} ({target.stat().st_size / 1e6:.0f} MB)')


if __name__ == '__main__':
    main()
