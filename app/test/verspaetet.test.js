import test from 'node:test';
import assert from 'node:assert/strict';
import { FreeKeyer } from '../js/keyer.js';
import { NOTE } from '../js/decoder.js';

/** Gibt ein C mit 20 WPM. Der Rechner ist beim dritten Element beschäftigt: Dessen Beginn kommt um late ms zu spät an. */
function keyC(late) {
  const keyer = new FreeKeyer({ wpm: 20 });
  const events = [];
  let t = 1000;
  [NOTE.DAH, NOTE.DIT, NOTE.DAH, NOTE.DIT].forEach((note, i) => {
    const length = note === NOTE.DAH ? 180 : 60;
    events.push({ at: t + (i === 2 ? late : 0), run: () => keyer.key(note, true, t0) }, { at: t + length, run: () => keyer.key(note, false, t0 + length) });
    const t0 = t;
    t += length + 60;
  });
  for (let now = 1000; now < 2500; now += 10) {
    keyer.poll(now); // die Uhr der App kommt vor der Meldung an die Reihe
    while (events.length && events[0].at <= now) events.shift().run();
  }
  return keyer.text.trim();
}

test('Kommt eine Meldung der Taste verspätet an, zerfällt das Zeichen nicht', () => {
  assert.equal(keyC(0), 'C');
  assert.equal(keyC(70), 'C');
  assert.equal(keyC(100), 'C');
});
