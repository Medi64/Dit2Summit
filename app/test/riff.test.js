import test from 'node:test';
import assert from 'node:assert/strict';
import { yodel } from '../js/jodler.js';
import { BARS, BEAT, FINALE, PICKUP, PUFF, RIFF, band, music, puff, riff } from '../js/riff.js';
import { Player } from '../js/audio.js';
import { SCENES } from '../js/szenen.js';

const RATE = 48000;
const loudness = (sound) => Math.sqrt(sound.reduce((sum, v) => sum + v * v, 0) / sound.length);

test('Riff: schliesst an den Jodler an, ist nicht lauter, übersteuert nicht und klingt bis zur Stille aus', () => {
  const song = yodel(RATE);
  const [bands, sides] = [riff(RATE), music(RATE)];
  const at = (ms) => Math.round((ms * RATE) / 1000);
  assert.equal(sides.length, 2);
  assert.notDeepEqual(bands[0], bands[1], 'Links und rechts spielt je eine eigene Gitarre');
  for (const [side, all] of sides.entries()) {
    assert.deepEqual(all.slice(0, at(PICKUP)), song.slice(0, at(PICKUP)), 'Der Jodler bleibt, wie er ist');
    assert.ok(all.every((v) => Math.abs(v) < 1)); // auch kein NaN
    assert.ok(loudness(bands[side]) < loudness(song.slice(0, at(PICKUP))));
    assert.ok(all.slice(-50).every((v) => Math.abs(v) < 0.001));
    for (let beat = 0; beat < BARS * 4; beat++) assert.ok(loudness(all.slice(at(RIFF + beat * BEAT), at(RIFF + (beat + 1) * BEAT))) > 0.1, `Schlag ${beat}`);
  }
});

test('Pointe: Vorher ist es still, dann folgt sie, nicht lauter als der Jodler', () => {
  const [all] = music(RATE);
  const at = Math.round((PUFF * RATE) / 1000);
  assert.ok(all.slice(at - 4000, at).every((v) => Math.abs(v) < 0.005));
  assert.ok(loudness(all.slice(at, at + 0.5 * RATE)) > 0.05);
  assert.ok(puff(RATE).every((v) => Math.abs(v) <= 0.601));
  assert.ok(Math.abs(all.at(-1)) < 0.001);
});

test('Riff: zwei Runden zu 16 Schlägen, wie die Berggeiss in style.css', () => {
  assert.equal(Math.round((FINALE - RIFF) / BEAT), 2 * 16);
});

test('Startbild: Der Jodler wartet nicht auf das Riff, sonst bleibt er auf langsamen Rechnern stumm', async () => {
  let worker;
  globalThis.Worker = class { constructor() { worker = this; } postMessage(rate) { this.rate = rate; } terminate() { this.ended = true; } };
  try {
    const sound = SCENES.jodler.sound(8000);
    assert.equal(worker.rate, 8000);
    worker.onmessage({ data: [yodel(8000)] });
    const song = await sound; // das Riff fehlt noch
    assert.equal(song.length, 1);
    assert.equal(song.at, PICKUP);
    assert.ok(!worker.ended);
    worker.onmessage({ data: band(8000) });
    assert.equal((await song.next).length, 2);
    assert.ok(worker.ended);
  } finally { delete globalThis.Worker; }
  const [spare, whole] = [await SCENES.jodler.sound(8000), music(8000)]; // ohne Worker
  assert.equal((await spare.next)[1].length + Math.round(PICKUP * 8), whole[1].length);
});

test('Startbild: Das Riff schliesst im Takt an, auch wenn es erst später berechnet ist', () => {
  const starts = [];
  const player = new Player();
  const node = { gain: {}, connect: (x) => x, disconnect() {} };
  player.ctx = { currentTime: 10, sampleRate: 100, destination: {}, outputLatency: 0.02, createGain: () => node, createBuffer: () => ({ copyToChannel() {} }), createBufferSource: () => ({ ...node, start: (...when) => starts.push(when) }) };
  assert.equal(player.sing([new Float32Array(9)]), 20);
  player.ctx.currentTime = 11;
  player.join([new Float32Array(9)], 4000); // rechtzeitig
  player.ctx.currentTime = 15.5;
  player.join([new Float32Array(9)], 4000); // zu spät: 1.5 s überspringen
  assert.deepEqual(starts, [[10, 0], [14, 0], [14, 1.5]]);
});
