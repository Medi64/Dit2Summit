import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../js/session.js';
import { Activation } from '../js/activator.js';
import { ditMs } from '../js/morse.js';

const read = async (saved, n) => {
  globalThis.localStorage = { getItem: () => (saved ? JSON.stringify(saved) : null), setItem() {} };
  return (await import(`../js/store.js?${n}`)).store;
};

test('Beide Tempi starten mit dem bisherigen Wert', async () => {
  const old = (await read({ settings: { wpm: 18, hz: 650 } }, 1)).settings;
  assert.deepEqual([old.wpm, old.keyWpm, old.hz], [18, 18, 650]);
  const own = (await read({ settings: { wpm: 18, keyWpm: 13 } }, 2)).settings;
  assert.deepEqual([own.wpm, own.keyWpm], [18, 13]);
  const fresh = (await read(null, 3)).settings;
  assert.deepEqual([fresh.wpm, fresh.keyWpm], [15, 15]);
});

test('Rufzeichen-Training: Punkte nach dem Hören, Timing nach dem Geben', () => {
  let now = 0;
  const jobs = [];
  const clock = { now: () => now, after: (ms, run) => { const job = { at: now + ms, run }; jobs.push(job); return job; }, cancel: (job) => { const i = jobs.indexOf(job); if (i >= 0) jobs.splice(i, 1); } };
  const session = new Session({ calls: ['EE'], wpm: 18, keyWpm: 12, wait: Infinity, play: (text, done) => done(), stop() {}, clock });
  assert.equal(session.wpm, 18);
  session.expect();
  assert.equal(session.decoder.nominal, ditMs(12));
});

test('Activator: Chaser nach dem Hören, eigene Taste nach dem Geben', () => {
  const a = new Activation({ own: 'HB9ABC/P', wpm: 18, keyWpm: 12, hz: 600, play() {}, stop() {}, clock: { now: () => 0, after() {}, cancel() {} } });
  assert.equal(a.keyer.decoder.nominal, ditMs(12));
  for (let i = 0; i < 50; i++) { const { wpm } = a.newChaser(); assert.ok(wpm >= 15 && wpm <= 18); }
});

test('Ziel beim Geben übernimmt das bisherige Zieltempo', async () => {
  assert.equal((await read({ profile: { from: 15, to: 18 } }, 4)).profile.keyTo, 18);
  assert.equal((await read({ profile: { from: 15, to: 18, keyTo: 14 } }, 5)).profile.keyTo, 14);
  assert.equal((await read({}, 6)).profile, null);
});

test('Bandrauschen im Activator übernimmt den bisherigen Wert und ist danach unabhängig', async () => {
  assert.equal((await read({ settings: { qrn: 'leicht' }, activator: { qsb: 'mittel' } }, 7)).activator.qrn, 'leicht');
  assert.equal((await read({ settings: { qrn: 'leicht' }, activator: { qrn: 'ohne' } }, 8)).activator.qrn, 'ohne');
  assert.equal((await read(null, 9)).activator.qrn, 'ohne');
});
