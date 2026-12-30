import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { findBoards, flash, load, identify, parseHex, startBootloader, waitForBootloader } from '../js/flashen.js';
import { FIRMWARE } from '../js/midi.js';
import { parseIoreg } from '../electron/seriell.js';
import { FakeBoard, FakeSerial } from './bedienung/promicro.js';

const APP = path.join(import.meta.dirname, '..');
const hex = await readFile(path.join(APP, 'firmware/interface-5V-16MHz.hex'), 'utf8');
const image = parseHex(hex);
const has = (board) => image.every((b, i) => b === board.flash[i]);

test('Version: Die App kennt die Fassung der beiliegenden Interface-Software', async () => {
  const source = await readFile(path.join(APP, '../interface/cw-interface-test/cw-interface-test.ino'), 'utf8');
  assert.equal(Number(/VERSION = (\d+);/.exec(source)[1]), FIRMWARE);
});

test('Flashen: Die beiliegende Software passt zum Quellcode', async () => {
  const folder = path.join(APP, '../interface/cw-interface-test');
  const files = (await readdir(folder)).sort();
  const sources = [...files.filter((f) => f.endsWith('.h')), ...files.filter((f) => f.endsWith('.ino'))];
  const hash = createHash('sha256');
  for (const f of sources) hash.update(await readFile(path.join(folder, f)));
  assert.equal(hash.digest('hex'), (await readFile(path.join(APP, 'firmware/quelle.sha256'), 'utf8')).trim(), 'interface/firmware-bauen.command laufen lassen');
  assert.ok(image.length % 128 === 0 && image.length > 15000 && image.length <= 28672);
});

test('Flashen: Beschädigte Hex-Dateien werden abgelehnt', () => {
  const lines = hex.trim().split(/\r?\n/);
  assert.throws(() => parseHex(''));
  assert.throws(() => parseHex(lines.slice(0, -1).join('\n')), 'Ende fehlt');
  assert.throws(() => parseHex(hex.replace('0C94', '0C95')), 'Prüfsumme');
  assert.throws(() => parseHex(':107000000000000000000000000000000000000080\n:00000001FF'), 'Bootloader');
});

test('Flashen: Boards erkennen, das Modell mit 3.3 V ablehnen', () => {
  const of = (vendor, product) => identify({ vendor, product });
  assert.equal(of(0x1b4f, 0x9205).boot, true);
  assert.equal(of(0x1b4f, 0x9206).boot, false);
  assert.equal(of(0x1b4f, 0x9203).falsch, true);
  assert.equal(of(0x1b4f, 0x9204).falsch, true);
  assert.equal(of(0x2341, 0x0036).boot, true);
  assert.equal(of(0x2a03, 0x8037).name, 'Arduino Micro');
  assert.equal(of(0x2341, 0x0043), null); // Uno, anderer Chip
  assert.equal(of(undefined, undefined), null);
});

test('Flashen: vom laufenden Programm bis zum Start des neuen, die erste Seite kommt zuletzt', async () => {
  const board = new FakeBoard();
  const serial = new FakeSerial(board);
  const [found] = await findBoards(serial);
  await startBootloader(found.port);
  const target = await waitForBootloader(serial, 2000);
  const steps = [];
  await flash(target.port, image, (v) => steps.push(v));
  assert.ok(has(board));
  assert.equal(board.order.at(-1), 0);
  assert.equal(new Set(board.order).size, image.length / 128);
  assert.deepEqual(board.opened, [1200, 57600]);
  assert.equal(steps.at(-1), 1);
  assert.ok(steps.every((v, i) => !i || v >= steps[i - 1]));
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(board.mode, 'programm');
});

test('Flashen: Ein Fehler beim Schreiben fällt auf, das Board bleibt im Bootloader', async () => {
  const board = new FakeBoard({ program: false, fault: 'schreiben' });
  await assert.rejects(flash(board.port, image), /kontrolle/);
  assert.ok(board.empty);
  board.fault = '';
  await flash(board.port, image); // zweiter Versuch
  assert.ok(has(board));
});

test('Flashen: Ausstecken mitten drin lässt kein halbes Programm starten', async () => {
  const board = new FakeBoard({ program: false, fault: 'abbruch' });
  await assert.rejects(flash(board.port, image), /antwort/);
  assert.ok(board.empty);
});

test('Flashen: Bei einem fremden Chip oder belegten Anschluss wird nichts gelöscht', async () => {
  const board = new FakeBoard({ fault: 'chip' });
  board.boot();
  await assert.rejects(flash(board.port, image), /antwort/);
  assert.ok(!board.log.includes('e') && !board.empty);
  const busy = new FakeBoard({ fault: 'belegt' });
  await assert.rejects(startBootloader(busy.port), /anschluss/);
  await assert.rejects(flash(busy.port, image), /anschluss/);
  const locked = new FakeBoard({ fault: 'recht' });
  assert.equal(await load(new FakeSerial(locked), image), 'recht');
  // Direkt nach dem Einstecken fehlt das Recht nur kurz
  setTimeout(() => { locked.fault = ''; }, 300);
  assert.equal(await load(new FakeSerial(locked), image), '');
});

test('Flashen: Der ganze Ablauf lädt nur bei genau einem passenden Board', async () => {
  const states = [];
  const board = new FakeBoard();
  assert.equal(await load(new FakeSerial(board), image, { onState: (s) => states.push(s) }), '');
  assert.ok(has(board));
  assert.ok(!states.includes('reset'));
  const [a, b] = [new FakeBoard(), new FakeBoard()];
  assert.equal(await load(new FakeSerial(a, b), image), 'mehrere');
  const wrong = new FakeBoard({ ids: [0x1b4f, 0x9204, 0x9203] });
  assert.equal(await load(new FakeSerial(wrong), image), 'modell');
  assert.equal(await load(new FakeSerial(wrong), image, { byHand: true }), 'modell');
  assert.equal(await load(new FakeSerial(), image), 'keinBoot');
  assert.equal(await load(new FakeSerial(), image, { byHand: true, stop: () => true }), 'gestoppt');
  assert.deepEqual([a, b, wrong].flatMap((x) => x.opened), [], 'kein Anschluss wurde geöffnet');
});

test('Flashen: Anschluss und Kennung aus der Ausgabe von ioreg', () => {
  const text = ['+-o Hub', '  "idVendor" = 1507', '  "idProduct" = 1552', '  +-o Leonardo', '    "idProduct" = 32822', '    "idVendor" = 9025', '      "IOCalloutDevice" = "/dev/cu.usbmodem13401"',
    '+-o Leonardo', '  "idProduct" = 32822', '  "idVendor" = 9025', '    "IOCalloutDevice" = "/dev/cu.usbmodem13401"'].join('\n');
  assert.deepEqual(parseIoreg(text), [{ file: '/dev/cu.usbmodem13401', vendor: 0x2341, product: 0x8036 }]);
});
