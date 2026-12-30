import test from 'node:test';
import assert from 'node:assert/strict';
import { FreeKeyer } from '../js/keyer.js';
import { encode, ditMs } from '../js/morse.js';
import { NOTE } from '../js/decoder.js';

/** Gibt text ab Zeit t. word: Wortabstand in Punktlängen. Ohne poll wie bei einer Tastenmeldung vor dem Zeitgeber. */
function send(keyer, text, t, { wpm = 15, word = 7, straight = false, poll = true } = {}) {
  const dit = ditMs(wpm);
  for (const c of text) {
    if (c === ' ') { t += (word - 3) * dit; continue; }
    for (const el of encode(c)) {
      const length = el === '-' ? 3 * dit : dit;
      const note = straight ? NOTE.STRAIGHT : el === '-' ? NOTE.DAH : NOTE.DIT;
      if (poll) keyer.poll(t);
      keyer.key(note, true, t); keyer.key(note, false, t += length);
      t += dit;
    }
    t += 2 * dit;
  }
  return t;
}

test('CW-Keyer schreibt Wörter fortlaufend mit', () => {
  for (const poll of [true, false]) {
    let shown = '';
    const k = new FreeKeyer({ wpm: 15, onChange: (text) => { shown = text; } });
    let t = send(k, 'CQ CQ DE HB9ABC', 0, { poll });
    k.poll(t + 5000); k.poll(t + 9000);
    assert.equal(shown, 'CQ CQ DE HB9ABC ');
    t = send(k, 'K', t + 60000, { poll });
    k.poll(t + 5000);
    assert.equal(shown, 'CQ CQ DE HB9ABC K ');
    k.clear();
    assert.equal(shown, '');
    k.poll(t + 9000);
    assert.equal(shown, '');
  }
});

test('CW-Keyer: Straight Key und unbekannte Zeichen', () => {
  const k = new FreeKeyer({ wpm: 15 });
  let t = send(k, 'PARIS PARIS', 0, { wpm: 12, straight: true });
  k.poll(t + 5000);
  assert.equal(k.text, 'PARIS PARIS ');
  t += 6000;
  for (let i = 0; i < 8; i++) { k.key(NOTE.DIT, true, t); k.key(NOTE.DIT, false, t += 80); t += 80; }
  k.poll(t + 5000);
  assert.equal(k.text, 'PARIS PARIS * ');
});

test('CW-Keyer: Tempo lässt sich zwischendurch ändern, der Text bleibt', () => {
  const k = new FreeKeyer({ wpm: 10 });
  let t = send(k, 'HB9', 0, { wpm: 10 });
  k.poll(t + 5000); t += 6000;
  k.setWpm(20);
  t = send(k, 'CQ DE K', t, { wpm: 20 });
  k.poll(t + 5000); t += 6000;
  k.setWpm(12);
  t = send(k, 'TEST TU', t, { wpm: 12 });
  k.poll(t + 5000);
  assert.equal(k.text, 'HB9 CQ DE K TEST TU ');
});
