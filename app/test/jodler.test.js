import test from 'node:test';
import assert from 'node:assert/strict';
import { LENGTH, SONG, yodel } from '../js/jodler.js';

test('Jodler der Berggeiss: richtige Länge, übersteuert nicht, beginnt und endet still, jede Silbe ist zu hören', () => {
  assert.equal(SONG.map(([syllable]) => syllable).join('-'), 'ho-la-di-ri-di-o-ho-la-ri-o');
  for (const rate of [44100, 48000]) {
    const sound = yodel(rate);
    assert.ok(Math.abs((sound.length / rate) * 1000 - LENGTH - 1950) < 5);
    assert.ok(sound.every((v) => Math.abs(v) <= 0.901)); // auch kein NaN
    assert.ok(sound.slice(0, 100).every((v) => Math.abs(v) < 0.01) && sound.slice(-100).every((v) => Math.abs(v) < 0.02));
    let at = 50;
    for (const [syllable, , length] of SONG) {
      const middle = sound.slice(((at + length * 0.6) * rate) / 1000, ((at + length * 0.9) * rate) / 1000);
      const loud = Math.sqrt(middle.reduce((sum, v) => sum + v * v, 0) / middle.length);
      assert.ok(loud > 0.12 && loud < 0.45, `${syllable} ${loud}`);
      at += length;
    }
  }
});
