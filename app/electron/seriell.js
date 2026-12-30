// Serielle Anschlüsse für das Laden der Interface-Software, auf dem Mac und unter Linux, ohne zusätzliche Bibliothek.
// Web Serial geht nicht: Electron zeigt damit keine Boards ohne Seriennummer, und die Auswahl verlangt auf dem Mac Zugriff auf Bluetooth.
import { execFile, spawnSync } from 'node:child_process';
import { closeSync, constants, openSync, readdirSync, readFileSync, readSync, realpathSync, writeSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Liest aus der Ausgabe von ioreg, welches USB-Gerät zu welchem Anschluss gehört */
export function parseIoreg(text) {
  const found = new Map();
  let vendor = 0;
  let product = 0;
  for (const line of text.split('\n')) {
    const [, key, value] = /"(idVendor|idProduct|IOCalloutDevice)" = "?([^"]+)"?/.exec(line) ?? [];
    if (key === 'idVendor') vendor = Number(value);
    else if (key === 'idProduct') product = Number(value);
    else if (key && value.startsWith('/dev/cu.usb')) found.set(value, { file: value, vendor, product });
  }
  return [...found.values()];
}

function linuxPorts() {
  return readdirSync('/sys/class/tty').filter((name) => name.startsWith('ttyACM')).flatMap((name) => {
    try {
      const device = path.dirname(realpathSync(`/sys/class/tty/${name}/device`));
      const id = (file) => parseInt(readFileSync(path.join(device, file), 'utf8'), 16);
      return [{ file: `/dev/${name}`, vendor: id('idVendor'), product: id('idProduct') }];
    } catch { return []; } // gerade ausgesteckt
  });
}

export class Port {
  constructor({ file, vendor, product }) { Object.assign(this, { file, vendor, product, fd: null }); }

  async open(baud) {
    const open = () => openSync(this.file, constants.O_RDWR | constants.O_NOCTTY | constants.O_NONBLOCK);
    const setup = open();
    // hupcl: Beim Schliessen fällt DTR ab, das startet nach 1200 Baud den Bootloader
    const { status } = spawnSync('stty', ['raw', '-echo', 'clocal', 'hupcl', 'min', '1', 'time', '0', String(baud)], { stdio: [setup, 'ignore', 'ignore'] });
    // Node macht den Anschluss für stty blockierend, darum zum Lesen ein zweites Mal öffnen, bevor der erste zugeht
    try { if (status !== 0) throw new Error('stty'); this.fd = open(); } finally { closeSync(setup); }
  }
  async read() {
    const buffer = Buffer.alloc(512);
    try { return buffer.subarray(0, readSync(this.fd, buffer)); } catch (error) {
      if (error.code === 'EAGAIN') return [];
      throw error;
    }
  }
  async write(bytes) {
    for (let at = 0, tries = 0; at < bytes.length;) {
      try { at += writeSync(this.fd, bytes, at); } catch (error) {
        if (error.code !== 'EAGAIN' || ++tries > 500) throw error;
        await new Promise((done) => setTimeout(done, 2));
      }
    }
  }
  async close() {
    if (this.fd === null) return;
    try { closeSync(this.fd); } catch { /* ausgesteckt */ }
    this.fd = null;
  }
}

export const serial = {
  async ports() {
    const list = process.platform === 'darwin'
      ? parseIoreg((await run('/usr/sbin/ioreg', ['-r', '-c', 'IOUSBHostDevice', '-l', '-w0'], { maxBuffer: 1 << 26 })).stdout)
      : linuxPorts();
    return list.map((p) => new Port(p));
  },
};
