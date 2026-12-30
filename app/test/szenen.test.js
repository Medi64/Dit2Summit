import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document ??= { documentElement: {} };
const { OPENING, SCENES } = await import('../js/szenen.js');
const { LANGUAGES } = await import('../js/texte.js');

const RATE = 8000;

test('Szenen: Der Ton ist hörbar, übersteuert nicht und klingt am Ende aus', () => {
  for (const [name, { sound }] of Object.entries(SCENES)) {
    if (name === 'jodler') continue; // jodler.test.js und riff.test.js
    const sides = sound(RATE);
    assert.equal(sides.length, 2);
    for (const side of sides) {
      const peak = side.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
      assert.ok(peak > 0.1 && peak < 1, `${name}: ${peak}`);
      assert.ok(Math.abs(side.at(-1)) < 0.02, `${name}: bricht am Ende ab`);
    }
  }
});

test('Szenen: Jede hat eine Beschreibung und nach dem Training Text in jeder Sprache', () => {
  assert.ok(OPENING.every((name) => SCENES[name] && !SCENES[name].nah));
  const data = { rate: 0.95, points: 1840, minutes: 31.4, ref: 'HB/ZH-015' };
  for (const [language, T] of Object.entries(LANGUAGES)) {
    for (const [name, { nah, text }] of Object.entries(SCENES)) {
      assert.ok(T.szenen.bild[name], `${language} ${name}`);
      assert.equal(!!text, !!nah);
      for (const type of [undefined, 'activator']) if (text) assert.ok(text(T.szenen, { ...data, type }).every((t) => t && !/undefined|NaN/.test(t)));
    }
  }
});
