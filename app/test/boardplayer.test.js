import test from 'node:test';
import assert from 'node:assert/strict';
import { messages, BoardPlayer } from '../js/boardplayer.js';
import { schedule } from '../js/morse.js';
import { fading } from '../js/audio.js';

const plain = { wpm: 18, hz: 600, extraGap: 0, qsb: 'ohne', qrm: 'ohne', qrn: 'ohne' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('Rufzeichen am Interface: gleicher Zeitplan wie am Rechner', () => {
  const { list, end } = messages('HB9HGW', plain, 0.5);
  const { tones, duration } = schedule('HB9HGW', 18, 0);
  const starts = list.filter((m) => m.data[0] === 0x90);
  assert.equal(starts.length, tones.length);
  tones.forEach((t, i) => assert.ok(Math.abs(starts[i].t - 400 - t.start) < 0.01));
  assert.ok(starts.every((m) => m.data[1] === 64 && m.data[2] === 64));
  assert.ok(Math.abs(end - 400 - duration) < 0.01);
  assert.deepEqual(list.at(-1).data, [0xb0, 123, 0]);
});

test('Störungen am Interface: Werte gültig, jeder Ton endet, QSB ändert die Lautstärke', () => {
  for (let i = 0; i < 200; i++) {
    const { list } = messages('HB9/DL1XYZ/P', { ...plain, hz: 800, qsb: 'stark', qrm: 'stark', qrn: 'leicht' }, 1);
    assert.ok(list.every((m) => m.data.every((v) => Number.isInteger(v) && v >= 0) && m.data[1] < 128 && m.data[2] < 128));
    const open = new Set();
    for (const { data: [type, note] } of list) {
      if (type === 0x90) { assert.ok(!open.has(note)); open.add(note); }
      if (type === 0x80) open.delete(note);
    }
    assert.equal(open.size, 0);
    const levels = list.filter((m) => m.data[0] === 0x90 && m.data[1] === 64).map((m) => m.data[2]);
    assert.ok(Math.max(...levels) - Math.min(...levels) > 0.25 * Math.max(...levels), levels.join());
  }
});

test('Abbruch: danach kommt nichts mehr ausser «Ruhe», die nächste Ausgabe wartet darauf', async () => {
  const sent = [];
  const player = new BoardPlayer((data, t) => sent.push({ data, t: t ?? performance.now() }), () => 0.5);
  let finished = 0;
  player.play('HB9HGW', plain, () => finished++);
  await sleep(600);
  player.stop();
  const count = sent.length;
  const quiet = sent.at(-1);
  assert.deepEqual(quiet.data, [0xb0, 123, 0]);
  assert.ok(sent.every((m) => m.t <= quiet.t));
  await sleep(200);
  assert.equal(sent.length, count);
  player.play('E', plain, () => finished++);
  assert.ok(sent.slice(count).every((m) => m.t >= quiet.t));
  await sleep(800);
  assert.equal(finished, 1);
});

test('Bandrauschen «leicht» bleibt weit unter dem Rufzeichen, aber hörbar', () => {
  for (const volume of [0.1, 0.5, 1]) {
    const { list } = messages('HB9HGW', { ...plain, qrn: 'leicht' }, volume);
    const noise = list.find((m) => m.data[1] === 28).data[2];
    const call = list.find((m) => m.data[0] === 0x90).data[2];
    assert.ok(noise >= 1 && noise <= call * 0.1, `${noise} zu ${call}`);
  }
});

test('Bandrauschen läuft durch: «Ruhe» schaltet es nicht ab, erst background(false)', async () => {
  const sent = [];
  const player = new BoardPlayer((data, t) => sent.push({ data, t: t ?? performance.now() }), () => 0.5);
  const noiseAtEnd = () => {
    let level = 0;
    for (const { data } of [...sent].sort((a, b) => a.t - b.t)) {
      if (data[1] === 123) level = 0;
      if (data[1] === 28) level = data[2];
    }
    return level;
  };
  player.background(true);
  assert.ok(noiseAtEnd() > 0);
  player.play('E', plain, () => {});
  await sleep(800);
  assert.ok(noiseAtEnd() > 0, 'nach dem Rufzeichen');
  const count = sent.length;
  await sleep(1100);
  assert.ok(sent.length > count, 'wird aufgefrischt');
  player.play('HB9HGW', plain, () => {}); await sleep(500); player.stop();
  assert.ok(noiseAtEnd() > 0, 'nach einem Abbruch');
  assert.ok(sent.every(({ data }) => data[1] !== 123 && !(data[1] === 28 && data[2] === 0)), 'keine Lücke im Rauschen');
  const ends = sent.filter(({ data }) => data[0] === 0x80).map(({ data }) => data[1]);
  assert.ok([64, 65, 66].every((n) => ends.slice(-3).includes(n)), 'alle Stimmen aus');
  player.background(false);
  assert.equal(noiseAtEnd(), 0);
  const last = sent.length;
  await sleep(1200);
  assert.equal(sent.length, last);
});

test('Rufzeichen, Störstationen und Bandrauschen übersteuern zusammen nie', () => {
  for (const volume of [0.1, 0.6, 1]) for (const qrm of ['ohne', 'mittel', 'stark']) for (let i = 0; i < 50; i++) {
    const { list } = messages('HB9HGW', { ...plain, qrm, qrn: 'leicht' }, volume);
    const level = { noise: list.find((m) => m.data[1] === 28).data[2] };
    for (const { data } of list) {
      if (data[0] === 0x90) level[data[1]] = data[2];
      if (data[0] === 0x80) level[data[1]] = 0;
      const total = Object.values(level).reduce((a, b) => a + b, 0);
      assert.ok(total <= 128, `${qrm} ${volume}: ${total}`); // 128 wegen des Rundens
    }
  }
});

test('QSB: im erlaubten Bereich, ohne Sprünge, jedes Mal ein anderer Verlauf', () => {
  for (const [qsb, floor] of [['mittel', 0.35], ['stark', 0.08]]) {
    const runs = Array.from({ length: 200 }, () => { const f = fading(qsb); return Array.from({ length: 400 }, (_, i) => f(i / 20)); });
    for (const r of runs) {
      assert.ok(r.every((v) => v >= floor - 1e-9 && v <= 1));
      assert.ok(r.every((v, i) => !i || Math.abs(v - r[i - 1]) < 0.12));
      assert.ok(Math.max(...r) - Math.min(...r) > 0.15);
    }
    const valleys = runs.map((r) => r.indexOf(Math.min(...r)));
    assert.ok(new Set(valleys).size > 80);
  }
});

test('Lautstärke lässt sich während der Ausgabe ändern, auch beim Bandrauschen', async () => {
  const sent = [];
  let volume = 1;
  const player = new BoardPlayer((data, t) => sent.push({ data, t: t ?? performance.now() }), () => volume);
  player.background(true);
  player.play('HB9', plain, () => {});
  await sleep(900);
  const before = sent.filter((m) => m.data[0] === 0x90).map((m) => m.data[2]);
  volume = 0.2;
  const count = sent.length;
  player.adjust();
  assert.ok(sent[count].data[1] === 28 && sent[count].data[2] < sent[0].data[2]);
  await sleep(700);
  const after = sent.slice(count).filter((m) => m.data[0] === 0x90).map((m) => m.data[2]);
  player.stop(); player.background(false);
  assert.ok(before.length && before.every((v) => v > 110), before.join());
  assert.ok(after.length && after.every((v) => v === 25), after.join());
});

test('Jede Stufe der Lautstärke ist hörbar lauter als die vorherige, auch mit starkem QRM', () => {
  for (const qrm of ['ohne', 'mittel', 'stark']) {
    const { loud } = messages('HB9HGW', { ...plain, qrm }, 1);
    for (let v = 2; v <= 10; v++) assert.ok(loud(1, v / 10) > loud(1, (v - 1) / 10) + 2, `${qrm} ${v}`);
  }
});

test('Pile-up: nie mehr als drei Stimmen, jeder Chaser vollständig, QRM nur in freien Stimmen', () => {
  for (let i = 0; i < 300; i++) {
    const size = 1 + (i % 10);
    const crowd = Array.from({ length: size }, (_, k) => ({ text: `DL${k}ABC`, wpm: 15 + (k % 9), hz: 450 + 30 * k, swing: 0, level: 0.4 + 0.06 * k }));
    const { list, end } = messages(crowd, { ...plain, qrm: ['ohne', 'mittel', 'stark'][i % 3], qsb: i % 2 ? 'stark' : 'ohne' }, 1);
    const open = new Map(); const pitch = {}; const heard = {};
    let load = 0;
    for (const { t, data: [type, note, value] } of list) {
      if (type === 0xb0 && note >= 25 && note <= 27) { assert.ok(!open.has(note + 39), 'Tonhöhe wechselt im Ton'); pitch[note + 39] = value * 10; }
      if (type === 0x90) {
        assert.ok(note >= 64 && note <= 66 && !open.has(note));
        open.set(note, value); heard[pitch[note]] = (heard[pitch[note]] ?? 0) + 1;
        load = Math.max(load, [...open.values()].reduce((x, y) => x + y, 0));
      }
      if (type === 0x80) open.delete(note);
      assert.ok(t <= end + 100.01);
    }
    assert.equal(open.size, 0);
    assert.ok(load <= 128, `Summe ${load}`);
    for (const c of crowd) assert.ok(heard[c.hz] >= schedule(c.text, c.wpm).tones.length, `${c.text} fehlt`);
  }
});
