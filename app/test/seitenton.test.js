import test from 'node:test';
import assert from 'node:assert/strict';
import { Sidetone } from '../js/audio.js';

/** Attrappe, die alle Kurven festhält: [Beginn, Endwert] */
function setup() {
  const curves = [];
  const ctx = {
    resume() {}, suspend() {}, state: 'running', currentTime: 1, destination: {},
    createOscillator: () => ({ frequency: {}, connect: (x) => x, start() {} }),
    createGain: () => ({ connect: (x) => x, gain: { setValueCurveAtTime(curve, at, length) {
      assert.ok(!curves.length || at >= curves.at(-1)[0] + length, 'Kurven überlappen sich, das wäre in Web Audio ein Fehler');
      curves.push([at, curve.at(-1)]);
    } } }),
  };
  globalThis.AudioContext = function AudioContext() { return ctx; };
  const tone = new Sidetone();
  tone.configure({ hz: 600, volume: 1 });
  return { ctx, curves, tone };
}

test('Seitenton: Beginnt sofort und dauert so lange wie an der Taste, auch wenn eine Meldung spät ankommt', () => {
  const { ctx, curves, tone } = setup();
  tone.key(true, 990); // 10 ms unterwegs
  ctx.currentTime = 1.052;
  tone.key(false, 1050); // nur 2 ms unterwegs
  assert.equal(curves[0][0], 1);
  assert.ok(Math.abs(curves[1][0] - 1.06) < 1e-9);
  assert.equal(curves[1][1], 0);
});

test('Seitenton: Sehr kurze Töne und Pausen überlappen nicht', () => {
  const { curves, tone } = setup();
  for (let i = 0; i < 3; i++) { tone.key(true, 1000 + i); tone.key(false, 1000 + i); }
  assert.equal(curves.length, 6);
});

test('Seitenton: Stummschalten beendet den Ton, beim Rufzeichen bleibt er stumm', () => {
  const { curves, tone } = setup();
  tone.key(true, 1000);
  tone.mute(true);
  assert.equal(curves.length, 2);
  tone.key(false, 1100);
  tone.key(true, 1200);
  assert.equal(curves.length, 2);
  tone.mute(false);
  tone.key(true, 1300);
  assert.equal(curves.length, 3);
});
