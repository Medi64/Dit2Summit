// Lädt die Interface-Software auf einen Pro Micro (ATmega32U4), über den Bootloader «Caterina» und das Protokoll AVR109.
// Hier ist nur der Ablauf, das Fenster dazu steht in flashfenster.js.

const PAGE = 128;
const APP_SIZE = 28672; // danach beginnt der Bootloader, er wird nie überschrieben
const CR = 13;

const SPARKFUN = 0x1b4f;
const ARDUINO = [0x2341, 0x2a03];

/**
 * Welches Board steckt an diesem Anschluss? null, wenn es keines mit diesem Chip ist.
 * boot: Der Bootloader wartet auf ein Programm. falsch: Modell mit 3.3 V und 8 MHz.
 * Das Modell verraten nur Boards von SparkFun, Nachbauten melden sich meist als Arduino Leonardo.
 */
export function identify({ vendor, product }) {
  const id = [vendor, product].map((n) => (n ?? 0).toString(16).toUpperCase().padStart(4, '0')).join(':');
  if (vendor === SPARKFUN && [0x9203, 0x9204].includes(product)) return { id, name: 'SparkFun Pro Micro 3.3 V', boot: product === 0x9203, falsch: true };
  if (vendor === SPARKFUN && [0x9205, 0x9206].includes(product)) return { id, name: 'SparkFun Pro Micro', boot: product === 0x9205, falsch: false };
  if (ARDUINO.includes(vendor) && [0x0036, 0x8036].includes(product)) return { id, name: 'Arduino Leonardo', boot: product === 0x0036, falsch: false };
  if (ARDUINO.includes(vendor) && [0x0037, 0x8037].includes(product)) return { id, name: 'Arduino Micro', boot: product === 0x0037, falsch: false };
  return null;
}

/** Liest eine Hex-Datei. Gibt das Programm zurück, aufgefüllt auf ganze Speicherseiten. */
export function parseHex(text) {
  const image = new Uint8Array(APP_SIZE).fill(0xff);
  let end = 0;
  let closed = false;
  for (const line of text.trim().split(/\r?\n/)) {
    if (closed || !/^:([0-9a-f]{2}){5,}$/i.test(line)) throw new Error('hex');
    const bytes = line.slice(1).match(/../g).map((h) => parseInt(h, 16));
    if (bytes.length !== bytes[0] + 5 || bytes.reduce((a, b) => a + b) % 256) throw new Error('hex');
    const address = bytes[1] * 256 + bytes[2];
    if (bytes[3] === 1) { closed = true; continue; }
    if (bytes[3] !== 0 || address + bytes[0] > APP_SIZE) throw new Error('hex');
    image.set(bytes.slice(4, -1), address);
    end = Math.max(end, address + bytes[0]);
  }
  if (!closed || !end || (image[0] === 0xff && image[1] === 0xff)) throw new Error('hex');
  return image.slice(0, Math.ceil(end / PAGE) * PAGE);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Startet den Bootloader: Anschluss mit 1200 Baud öffnen und wieder schliessen, wie es auch die Arduino IDE macht */
export async function startBootloader(port) {
  await openPort(port, 1200);
  await sleep(50);
  await port.close();
}

/** Verbindung zum Bootloader: ein Befehl, eine Antwort. port.read() gibt sofort zurück, was da ist, und meldet einen Fehler nach dem Ausstecken. */
class Bootloader {
  constructor(port) { this.port = port; }
  async ask(bytes, length, ms = 3000) {
    const answer = [];
    try {
      await this.port.read(); // Reste verwerfen
      await this.port.write(Uint8Array.from(bytes));
      for (const end = Date.now() + ms; ;) {
        answer.push(...await this.port.read());
        if (answer.length >= length) return answer.slice(0, length);
        if (Date.now() > end) break;
        await sleep(2);
      }
    } catch { /* ausgesteckt */ }
    throw new Error('antwort');
  }
  async expect(bytes, answer, ms) {
    const got = await this.ask(bytes, answer.length, ms);
    if (got.some((b, i) => b !== answer[i])) throw new Error('antwort');
  }
}

/** Unter Linux darf der Benutzer den Anschluss vielleicht nicht verwenden. Direkt nach dem Einstecken fehlt das Recht kurz immer. */
async function openPort(port, baud) {
  for (let tries = 0; ; tries++) {
    try { return await port.open(baud); } catch (error) {
      if (error.code !== 'EACCES') throw new Error('anschluss');
      if (tries === 5) throw new Error('recht');
      await sleep(200);
    }
  }
}

const code = (text) => [...text].map((c) => c.charCodeAt(0));

/**
 * Löscht das alte Programm, schreibt das neue und liest alles zur Kontrolle zurück.
 * Die erste Seite kommt zuletzt: Solange sie leer ist, bleibt das Board im Bootloader. Bricht etwas ab, geht es darum nochmals.
 */
export async function flash(port, image, progress = () => {}) {
  await openPort(port, 57600);
  const boot = new Bootloader(port);
  let erased = false;
  try {
    const seek = (page) => { const word = (page * PAGE) / 2; return boot.expect([65, word >> 8, word & 255], [CR]); };
    const part = (page) => image.subarray(page * PAGE, (page + 1) * PAGE);
    const write = async (page) => { await seek(page); await boot.expect([66, 0, PAGE, 70, ...part(page)], [CR]); };
    const verify = async (page) => {
      await seek(page);
      const got = await boot.ask([103, 0, PAGE, 70], PAGE);
      if (part(page).some((b, i) => b !== got[i])) throw new Error('kontrolle');
    };
    // Erst sicher sein, dass der richtige Bootloader und der richtige Chip antworten
    await boot.expect(code('S'), code('CATERIN'));
    await boot.expect(code('s'), [0x87, 0x95, 0x1e]);
    await boot.expect(code('b'), [89, 0, PAGE]);
    await boot.expect(code('P'), [CR]);
    erased = true;
    await boot.expect(code('e'), [CR], 10000);
    const pages = image.length / PAGE;
    const total = pages * 2;
    let done = 0;
    for (const step of [write, verify]) for (let page = 1; page < pages; page++) { await step(page); progress(++done / total); }
    await write(0);
    progress(++done / total);
    await verify(0);
    erased = false;
    progress(1);
    // Startet das neue Programm sofort. Bleibt die Antwort aus, startet es nach 8 Sekunden von selbst.
    await boot.expect(code('E'), [CR]).catch(() => {});
  } catch (error) {
    if (erased) await boot.expect(code('e'), [CR], 10000).catch(() => {}); // nie ein halbes Programm stehen lassen
    throw error instanceof Error && ['antwort', 'kontrolle'].includes(error.message) ? error : new Error('antwort');
  } finally {
    await port.close();
  }
}

/** Sucht die Boards an diesem Rechner */
export async function findBoards(serial) {
  return (await serial.ports()).map((port) => ({ port, ...identify(port) })).filter((b) => b.id);
}

/** Wartet, bis genau ein Bootloader da ist. stop() bricht das Warten ab. */
export async function waitForBootloader(serial, ms, stop = () => false) {
  for (let t = 0; t < ms && !stop(); t += 200) {
    const boards = (await findBoards(serial)).filter((b) => b.boot);
    if (boards.length > 1) throw new Error('mehrere');
    if (boards.length) return boards[0];
    await sleep(200);
  }
  return null;
}

/**
 * Der ganze Ablauf vom Knopfdruck an. byHand: Das Board meldet sich nicht, die Person startet den Bootloader über RST.
 * onState('reset' | 'laden') sagt, was gerade läuft. Gibt '' zurück, 'gestoppt' oder den Schlüssel der Fehlermeldung.
 */
export async function load(serial, image, { byHand = false, onState = () => {}, progress = () => {}, stop = () => false } = {}) {
  try {
    const boards = await findBoards(serial);
    if (boards.length > 1) return 'mehrere';
    if (boards[0]?.falsch) return 'modell';
    if (!byHand && !boards.length) return 'keinBoot';
    let target = boards[0]?.boot ? boards[0] : null;
    if (!byHand && !target) {
      onState('laden');
      await startBootloader(boards[0].port);
      target = await waitForBootloader(serial, 8000);
    }
    if (!target) {
      onState('reset');
      target = await waitForBootloader(serial, 120000, stop);
      if (stop()) return 'gestoppt';
      if (!target) return 'keinBoot';
    }
    if (target.falsch) return 'modell';
    onState('laden');
    await sleep(300); // das Betriebssystem richtet den Anschluss noch ein
    await flash(target.port, image, progress);
    return '';
  } catch (error) {
    return ['anschluss', 'recht', 'antwort', 'kontrolle', 'mehrere'].includes(error.message) ? error.message : 'antwort';
  }
}
