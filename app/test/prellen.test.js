import test from 'node:test';
import assert from 'node:assert/strict';
import { Interface } from '../js/midi.js';
import { record, empty, summary, bounceCard, KEEP } from '../js/prellen.js';

test('Prellen: Meldungen des Interface landen beim richtigen Kontakt', () => {
  const seen = [];
  const device = new Interface({ onKey: () => seen.push('taste'), onStatus() {}, onBounce: (c, ms) => seen.push(c, ms) });
  device.receive({ data: [0xb0, 117, 27] });
  device.receive({ data: [0xb0, 118, 0] });
  assert.deepEqual(seen, ['tip', 13.5, 'ring', 0]);
});

test('Prellen: nur die letzten Tastendrücke bleiben, Straight Key getrennt', () => {
  const b = empty();
  for (let i = 0; i < KEEP + 5; i++) record(b, 'tip', i < 5 ? 14 : i % 2, 'paddle');
  record(b, 'tip', 3, 'straight');
  assert.equal(record(b, 'ring', 3, 'straight'), false);
  assert.deepEqual(summary(b.tip), { count: KEEP, bounced: KEEP / 2, stats: { min: 1, mean: 1, max: 1 } });
  assert.deepEqual(summary([0, 0.5, 13, 2]).stats, { min: 0.5, mean: 5.2, max: 13 });
  assert.equal(summary([0, 0]).stats, null);
  assert.deepEqual(b.straight, [3]);
  assert.deepEqual(b.ring, []);
  assert.match(bounceCard(b, { key: 'paddle', swap: true }, ''), /Strich: 50 von 100 Tastendrücken mit Prellen/);
});
