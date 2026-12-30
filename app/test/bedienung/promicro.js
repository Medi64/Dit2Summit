// Nachgebildeter Pro Micro mit dem Bootloader «Caterina», geschrieben nach Caterina.c aus dem Arduino-Kern.
// Verhält sich wie electron/seriell.js, für die Tests ohne Hardware.
const PAGE = 128;
const SIZE = 28672;
const text = (s) => [...s].map((c) => c.charCodeAt(0));

export class FakeSerial {
  constructor(...boards) { this.boards = boards; }
  async ports() { return this.boards.filter((b) => b.plugged && b.port).map((b) => b.port); }
}

export class FakeBoard {
  /** ids: [Hersteller, Produkt mit Programm, Produkt im Bootloader]; fault: 'schreiben', 'abbruch', 'chip', 'stumm', 'belegt' oder 'recht' */
  constructor({ ids = [0x2341, 0x8036, 0x0036], program = true, fault = '', onStart = () => {} } = {}) {
    Object.assign(this, { ids, fault, onStart, plugged: true, flash: new Uint8Array(SIZE).fill(0xff), order: [], log: [], opened: [] });
    if (program) this.flash.fill(0x11, 0, 1000);
    if (program) this.run(); else this.boot();
  }
  get empty() { return this.flash[0] === 0xff && this.flash[1] === 0xff; }
  attach(product, boot) {
    const board = this;
    this.input = [];
    this.port = {
      vendor: this.ids[0],
      product,
      async open(baud) {
        if (board.fault === 'belegt') throw new Error('busy');
        if (board.fault === 'recht') throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
        board.opened.push(baud);
        this.baud = baud;
      },
      async read() { if (board.gone) throw new Error('weg'); return board.input.splice(0); },
      async write(data) { if (boot) board.receive([...data]); },
      async close() { if (!boot && this.baud === 1200 && board.fault !== 'stumm') setTimeout(() => board.boot(), 300); },
    };
  }
  boot() { this.mode = 'boot'; this.attach(this.ids[2], true); }
  run() { this.mode = 'programm'; this.attach(this.ids[1], false); this.onStart(this); }
  reset() { this.boot(); }
  send(bytes) { this.input.push(...bytes); }
  receive(d) {
    const command = String.fromCharCode(d[0]);
    this.log.push(command);
    if (command === 'S') return this.send(text('CATERIN'));
    if (command === 's') return this.send(this.fault === 'chip' ? [0x0f, 0x95, 0x1e] : [0x87, 0x95, 0x1e]);
    if (command === 'b') return this.send([89, 0, PAGE]);
    if (command === 'P' || command === 'L') return this.send([13]);
    if (command === 'e') { this.flash.fill(0xff); return this.send([13]); }
    if (command === 'A') { this.address = ((d[1] << 9) | (d[2] << 1)) & 0xffff; return this.send([13]); }
    if (command === 'B') {
      const length = d[1] * 256 + d[2];
      if (d[3] !== 70 || length !== PAGE || this.address % PAGE || d.length !== 4 + PAGE || this.address >= SIZE) throw new Error('Schreiben ausserhalb der Seiten');
      if (this.fault === 'abbruch' && this.order.length === 20) { this.plugged = false; this.gone = true; return undefined; }
      this.flash.set(d.slice(4), this.address);
      if (this.fault === 'schreiben' && this.address === 1280) this.flash[1290] ^= 1;
      this.order.push(this.address / PAGE);
      return this.send([13]);
    }
    if (command === 'g') { const length = d[1] * 256 + d[2]; this.send(this.flash.slice(this.address, this.address + length)); return undefined; }
    if (command === 'E') { this.send([13]); if (!this.empty) setTimeout(() => this.run(), 500); return undefined; }
    return this.send(text('?'));
  }
}
