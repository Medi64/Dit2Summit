import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule, encode, ditMs } from '../js/morse.js';
import { Decoder, NOTE } from '../js/decoder.js';
import { generateCallsign, buildBlock, parseAdif } from '../js/callsigns.js';
import { score, recommend } from '../js/scoring.js';
import { Session } from '../js/session.js';

/** Künstliche Uhr, damit ein ganzer Block in Millisekunden durchläuft */
class Clock {
  t = 0; jobs = new Map(); id = 0;
  now() { return this.t; }
  after(ms, fn) { this.jobs.set(++this.id, { at: this.t + ms, fn }); return this.id; }
  cancel(id) { this.jobs.delete(id); }
  run(ms, each = () => {}) {
    for (const end = this.t + ms; this.t < end;) {
      this.t += 1;
      for (const [id, job] of [...this.jobs]) if (job.at <= this.t && this.jobs.delete(id)) job.fn();
      each(this.t);
    }
  }
}

function setup(calls, options = {}) {
  const clock = new Clock();
  const log = { played: 0, end: null };
  const session = new Session({
    calls, wpm: 15, clock, stop() {},
    play: (call, done) => { log.played++; clock.after(1000, done); },
    onEnd: (r) => { log.end = r; }, ...options,
  });
  const run = (ms) => clock.run(ms, () => session.poll());
  const send = (text, { wpm = 15, straight = false, gap = 3 } = {}) => {
    const dit = ditMs(wpm);
    for (const c of text) {
      for (const el of encode(c)) {
        const note = straight ? NOTE.STRAIGHT : el === '-' ? NOTE.DAH : NOTE.DIT;
        session.key(note, true, clock.now()); run(Math.round(el === '-' ? 3 * dit : dit));
        session.key(note, false, clock.now()); run(Math.round(dit));
      }
      run(Math.round((gap - 1) * dit));
    }
  };
  return { clock, session, log, run, send };
}

test('Zeitplan: PARIS mit Wortabstand dauert 50 Punktlängen', () => {
  assert.equal(schedule('PARIS', 20).duration, 43 * 60);
  assert.equal(schedule('EE', 20, 2).tones[1].start, 6 * 60);
});

test('Decoder: Paddle und Straight Key, auch bei abweichendem Tempo', () => {
  for (const options of [{}, { straight: true }, { straight: true, wpm: 12 }, { straight: true, wpm: 19 }]) {
    const { session, run, send } = setup(['HB9HGW/P', 'X']);
    session.start(); run(1001); send('HB9HGW/P', options); run(900);
    assert.equal(session.results[0]?.state, 'gut', JSON.stringify(options));
  }
});

test('Decoder: zu enge und zu weite Abstände fallen auf', () => {
  const chars = [];
  const d = new Decoder({ wpm: 15, onChar: (c) => chars.push(c.timing) });
  let t = 0;
  for (const gap of [3, 2.02, 6, 2.1, 5.6, 3]) { d.key(NOTE.DIT, true, t); d.key(NOTE.DIT, false, t += 80); d.poll(t += gap * 80); }
  assert.deepEqual(chars, ['gut', 'gut', 'knapp', 'weit', 'gut', 'gut']);
});

test('Punkte nach der Formel', () => {
  assert.equal(score({ repetitions: 0, wpm: 18, reaction: 0, wait: Infinity }), 100);
  assert.equal(score({ repetitions: 0, wpm: 15, reaction: 0, wait: Infinity }), 83);
  assert.equal(score({ repetitions: 0, wpm: 18, reaction: 1000, wait: 2000 }), 110);
  assert.equal(score({ repetitions: 8, wpm: 15, reaction: 0, wait: 2000 }), 0);
});

test('Falsch, dann richtig: eine Wiederholung', () => {
  const { session, run, send, log } = setup(['DL1ABC', 'X']);
  session.start(); run(1001); send('DL1ABD'); run(600);
  assert.equal(session.phase, 'falsch');
  run(3000 + 1001); assert.equal(session.phase, 'geben');
  send('DL1ABC'); run(600);
  assert.deepEqual([session.results[0].state, session.results[0].repetitions, log.played], ['wdh', 1, 2]);
});

test('Zu langes Warten: nach vier Wiederholungen Fehler mit 0 Punkten', () => {
  const { session, run, log } = setup(['DL1ABC', 'X'], { maxRepetitions: 4 });
  session.start(); run(5 * 3000 + 4 * 3000 + 10);
  assert.equal(session.phase, 'loesung');
  assert.deepEqual([session.results[0].state, session.points, log.played], ['fehler', 0, 5]);
});

test('Unendlich warten und wiederholen', () => {
  const { session, run } = setup(['DL1ABC'], { wait: Infinity, maxRepetitions: Infinity });
  session.start(); run(60000);
  assert.equal(session.phase, 'geben');
});

test('Pause wiederholt die Ausgabe, ohne zu zählen, und stoppt die Übungszeit', () => {
  const { session, run, send, log } = setup(['DL1ABC']);
  session.start(); run(500); session.pause(); run(10000); session.resume(); run(1001);
  send('DL1ABC'); run(3000);
  assert.equal(log.end.complete, true);
  assert.equal(log.end.results[0].state, 'gut');
  assert.ok(log.end.duration < 10000, String(log.end.duration));
});

test('Pause während der Rückmeldung geht danach weiter', () => {
  const { session, run } = setup(['A', 'B']);
  session.start(); run(1); session.skip(); run(100); session.pause(); run(9000);
  assert.equal(session.index, 0);
  session.resume(); run(700); assert.equal(session.index, 1);
});

test('Überspringen zählt 0 Punkte, ganzer Block endet', () => {
  const { session, run, send, log } = setup(['DL1ABC', 'HB9ABC']);
  session.start(); run(10); session.skip(); session.skip();
  assert.equal(session.results.length, 1);
  run(3001 + 1001); send('HB9ABC'); run(3000);
  assert.deepEqual(log.end.results.map((r) => r.state), ['uebersprungen', 'gut']);
  assert.equal(log.end.rate, 0.5);
});

test('Geben während der Ausgabe zählt nicht', () => {
  const { session, run, send } = setup(['E', 'X']);
  session.start(); run(100); send('T'); assert.equal(session.typed.length, 0);
  run(1000); send('E'); run(700); assert.equal(session.results[0].state, 'gut');
});

test('Rufzeichen: gültig und im Block ohne Wiederholung', () => {
  for (let i = 0; i < 5000; i++) assert.match(generateCallsign(), /^[A-Z0-9]{1,2}\d[A-Z]{2,3}(\/P)?$|^(S5|E7|9A|4X)\d[A-Z]{2,3}(\/P)?$/);
  assert.equal(new Set(buildBlock(20)).size, 20);
  assert.equal(buildBlock(20, ['HB9ABC', 'DL1XYZ']).length, 20);
});

test('ADIF: Rufzeichen einmal, gross geschrieben, Unbrauchbares weggelassen', () => {
  const adif = 'Kopf <EOH> <CALL:6>hb9abc<BAND:3>20m<EOR><call:6:S>HB9ABC <eor><CALL:9>DL1XYZ/P <eor><CALL:2>AB<eor><OLD_CALL:5>F1ABC';
  assert.deepEqual(parseAdif(adif), ['HB9ABC', 'DL1XYZ/P']);
});

test('Empfehlung nach drei Blöcken mit 90 %', () => {
  const s = (wpm, rate = 0.9, l = 'ohne', complete = true) => ({ wpm, rate, qsb: l, qrm: l, complete });
  assert.equal(recommend([s(15), s(15)], 18), null);
  assert.deepEqual(recommend([s(15), s(15), s(15, 0.1, 'ohne', false), s(15)], 18), { wpm: 16 });
  assert.equal(recommend([s(15), s(15, 0.85), s(15)], 18), null);
  assert.equal(recommend([s(14), s(15), s(15)], 18), null);
  assert.deepEqual(recommend([s(18), s(18), s(18)], 18), { wpm: 18, qsb: 'mittel', qrm: 'mittel' });
  assert.deepEqual(recommend([s(18, 1, 'stark'), s(18, 1, 'stark'), s(18, 1, 'stark')], 18), { wpm: 18, done: true });
  // Es gilt das eigene Zieltempo beim Hören, ein höheres Übungstempo wird nicht gesenkt.
  assert.deepEqual(recommend([s(15), s(15), s(15)], 15), { wpm: 15, qsb: 'mittel', qrm: 'mittel' });
  assert.deepEqual(recommend([s(18), s(18), s(18)], 20), { wpm: 19 });
  assert.deepEqual(recommend([s(17), s(17), s(17)], 15), { wpm: 17, qsb: 'mittel', qrm: 'mittel' });
});

test('Aufschreiben: Wartezeit erst ab noted(), Geben ohne noted() zählt auch', () => {
  const a = setup(['DL1ABC'], { notes: true });
  a.session.start(); a.session.writing('DL1ABC'); a.run(60000);
  assert.equal(a.session.phase, 'geben');
  a.session.noted(); a.run(1900); assert.equal(a.session.phase, 'geben');
  a.run(200); assert.equal(a.session.phase, 'falsch');
  a.run(3000); assert.equal(a.session.repetition, 1);
  a.run(9000); assert.equal(a.session.phase, 'geben', 'nach der Wiederholung wartet er wieder auf noted()');

  const b = setup(['DL1ABC'], { notes: true });
  b.session.start(); b.session.writing('DL1ABC'); b.run(30000); b.send('DL1ABC'); b.run(3000);
  assert.equal(b.log.end.results[0].state, 'gut');
  const slow = b.log.end.points;

  const c = setup(['DL1ABC'], { notes: true });
  c.session.start(); c.session.writing('DL1ABC'); c.run(30000); c.session.noted(); c.send('DL1ABC'); c.run(3000);
  assert.ok(c.log.end.points > slow, 'Bonus zählt ab noted()');

  const d = setup(['DL1ABC'], { notes: true });
  d.session.start(); d.run(100); d.session.noted(); d.run(4000);
  assert.equal(d.session.repetition + (d.session.phase === 'falsch' ? 1 : 0), 1, 'noted() schon während der Ausgabe');
});

test('Aufschreiben: ohne Eingabe kommt das Rufzeichen nach der Wartezeit nochmals', () => {
  const until = (x, phase) => { for (let i = 0; i < 3000 && x.session.phase !== phase; i++) x.run(10); assert.equal(x.session.phase, phase); };

  const a = setup(['DL1ABC'], { notes: true });
  a.session.start(); until(a, 'geben');
  a.run(1900); assert.equal(a.session.phase, 'geben');
  a.run(150); assert.equal(a.session.phase, 'hoeren');
  assert.equal(a.session.repetition, 1);
  until(a, 'geben'); a.run(1000); a.session.writing('DL1ABC'); a.run(60000);
  assert.equal(a.session.phase, 'geben', 'wer schreibt, hat beliebig Zeit');
  a.session.writing(''); a.run(2100);
  assert.equal(a.session.repetition, 2, 'Feld wieder geleert');

  const b = setup(['DL1ABC'], { notes: true });
  b.session.start(); b.run(120000);
  assert.equal(b.log.end.results[0].state, 'fehler', 'nach den Wiederholungen geht es weiter');
  assert.equal(b.log.end.results[0].repetitions, 4);

  const c = setup(['DL1ABC'], { notes: true });
  c.session.start(); until(c, 'geben'); c.run(1500); c.send('DL1ABC'); c.run(3000);
  assert.equal(c.log.end.results[0].repetitions, 0, 'wer gibt, wird nicht unterbrochen');

  const d = setup(['DL1ABC'], { notes: true, wait: Infinity });
  d.session.start(); d.run(60000);
  assert.equal(d.session.repetition, 0, 'unendliche Wartezeit');
});

test('Aufschreiben: Falsches im Feld führt nach der Wartezeit zur Wiederholung', () => {
  const until = (x, phase) => { for (let i = 0; i < 3000 && x.session.phase !== phase; i++) x.run(10); assert.equal(x.session.phase, phase); };
  const a = setup(['DL1ABC'], { notes: true });
  a.session.start(); a.session.writing('DL1'); until(a, 'geben');
  a.run(1500); a.session.writing('DL1A'); a.run(1500); a.session.writing('DL1AB');
  a.run(1900); assert.equal(a.session.phase, 'geben', 'Wartezeit ab dem letzten Tastendruck');
  a.run(200); assert.equal(a.session.phase, 'hoeren');
  assert.equal(a.session.missed, 'DL1AB');
  until(a, 'geben'); a.session.noted(); a.run(2100);
  assert.equal(a.session.repetition, 2, 'auch nach Enter');
  a.session.writing('DL1ABC'); until(a, 'geben'); a.run(60000);
  assert.equal(a.session.repetition, 2, 'richtig aufgeschrieben: keine Wiederholung');
  a.send('DL1ABC'); a.run(3000);
  assert.equal(a.log.end.results[0].state, 'wdh');

  const b = setup(['DL1ABC'], { notes: true });
  b.session.start(); b.session.writing('DL1ABD'); until(b, 'geben'); b.run(1000); b.send('DL1ABC'); b.run(3000);
  assert.equal(b.log.end.results[0].state, 'gut', 'gewertet wird, was gegeben wird');
});

test('Wer nach «Falsch» weitertastet oder schreibt, wird nicht unterbrochen', () => {
  const a = setup(['DL1ABC']);
  a.session.start(); a.run(1001);
  a.send('DL1'); a.run(1700); // hört mitten im Rufzeichen auf
  assert.equal(a.session.phase, 'falsch');
  a.send('ABCABC');
  assert.equal(a.session.phase, 'falsch', 'noch am Tasten');
  assert.equal(a.log.played, 1);
  a.run(2600); assert.equal(a.session.phase, 'falsch');
  a.run(300); assert.equal(a.session.phase, 'hoeren', 'nach der Ruhe');
  assert.equal(a.log.played, 2);

  a.run(1001); a.send('E'); a.run(600);
  assert.equal(a.session.phase, 'falsch');
  a.session.key(NOTE.STRAIGHT, true, a.clock.now()); a.run(10000);
  assert.equal(a.session.phase, 'falsch', 'Taste noch gedrückt');
  a.session.key(NOTE.STRAIGHT, false, a.clock.now()); a.run(1000); a.session.writing('DL1AB'); a.run(2900);
  assert.equal(a.session.phase, 'falsch');
  a.run(200); assert.equal(a.session.phase, 'hoeren');
  assert.equal(a.session.repetition, 2);

  a.run(1001); a.send('E'); a.run(600);
  a.session.key(NOTE.STRAIGHT, true, a.clock.now()); a.session.pause(); a.session.resume(); a.run(700);
  assert.equal(a.session.phase, 'hoeren', 'Pause löst eine hängende Taste');
});

test('Vor dem Start passiert nichts, auch nicht durch Taste, Pause oder Überspringen', () => {
  const a = setup(['DL1ABC']);
  a.send('E'); a.session.pause(); a.session.skip(); a.run(5000);
  assert.equal(a.session.phase, 'bereit');
  assert.equal(a.session.paused, false);
  assert.ok(!a.log.played);
  a.session.start();
  assert.equal(a.session.phase, 'hoeren');
});

test('Falsches Timing gilt als Fehler, auch wenn die Zeichen stimmen', () => {
  const a = setup(['DL1ABC']);
  a.session.start(); a.run(1001); a.send('DL1ABC', { gap: 6 }); a.run(600);
  assert.equal(a.session.phase, 'falsch');
  assert.equal(a.session.reason, 'timing');
  assert.equal(a.session.typed.map((c) => c.char).join(''), 'DL1ABC');
  a.run(4300); a.send('DL1ABC'); a.run(900);
  assert.equal(a.session.phase, 'richtig');
  assert.equal(a.session.results[0].state, 'wdh');

  const b = setup(['DL1ABC']);
  b.session.start(); b.run(1001); b.send('DL1ABD'); b.run(900);
  assert.equal(b.session.reason, 'zeichen');
});

test('Nach dem Rufzeichen kurz Ruhe: Tasten zählt erst danach, auch nach einer Pause', () => {
  const a = setup(['E'], { settle: 250 });
  a.session.start(); a.run(1100);
  assert.equal(a.session.phase, 'hoeren');
  a.session.key(NOTE.DIT, true, a.clock.now()); a.run(80); a.session.key(NOTE.DIT, false, a.clock.now());
  a.session.pause(); a.run(5000); a.session.resume(); a.run(1200);
  assert.equal(a.session.phase, 'hoeren');
  a.run(60); assert.equal(a.session.phase, 'geben');
  a.send('E'); a.run(700);
  assert.equal(a.session.results[0].state, 'gut');
  assert.equal(a.log.played, 2);
});

test('Fehlversuche werden festgehalten, auch beim abgebrochenen Rufzeichen', () => {
  const { session, run, send, log } = setup(['SP9XYZ', 'DL1ABC'], { maxRepetitions: 9 });
  session.start(); run(1001); send('HB9XYZ'); run(600);
  assert.equal(session.phase, 'falsch');
  run(3000 + 1001); send('SP9XYZ'); run(600 + 1700 + 1001);
  assert.deepEqual(session.results[0].tries.map((t) => [t.reason, t.given]), [['zeichen', 'HB9XYZ']]);
  send('DL1ABD'); run(600); session.end(false);
  assert.deepEqual([log.end.open.call, log.end.open.tries.map((t) => t.given)], ['DL1ABC', ['DL1ABD']]);
});

test('Zusammengelaufene Zeichen gelten als zu knapper Abstand, nicht als passendes Timing', () => {
  const dit = ditMs(15);
  const answer = (marks) => { // marks: Punkte, Striche und Abstände in Punktlängen
    const a = setup(['CYX/P']);
    a.session.start(); a.run(1001);
    for (const m of marks) {
      if (typeof m === 'number') { a.run(Math.round(m * dit)); continue; }
      const note = m === '-' ? NOTE.DAH : NOTE.DIT;
      a.session.key(note, true, a.clock.now()); a.run(Math.round((m === '-' ? 3 : 1) * dit)); a.session.key(note, false, a.clock.now());
    }
    a.run(900);
    return [a.session.typed.map((c) => c.char).join(''), a.session.reason, a.session.typed.map((c) => c.timing).join()];
  };
  const char = (el) => [...el].flatMap((e, i) => (i ? [1, e] : [e]));
  const c = char('-.-.'); const y = char('-.--'); const x = char('-..-');
  assert.deepEqual(answer([...c, 3, ...y, 1.6, ...x]), ['C*', 'timing', 'gut,knapp']);
  assert.deepEqual(answer([...c, 3, ...y, 1, ...x]), ['C*', 'timing', 'gut,knapp']);
  assert.deepEqual(answer([...c, 3, ...char('.-.-')]), ['C*', 'zeichen', 'gut,unlesbar']);
  assert.deepEqual(answer([...c, 3, '.', 1.6, '-']), ['CA', 'timing', 'gut,knapp'], 'E und T als A gelesen');
});

test('Eine Pause mitten im Rufzeichen beendet die Antwort nicht, sie gilt als zu weiter Abstand', () => {
  const dit = ditMs(15);
  const { session, run, send } = setup(['GM1XYZ', 'X']);
  session.start(); run(1001);
  send('GM'); run(8 * dit); // zusammen rund 10 Punktlängen Pause
  assert.equal(session.phase, 'geben', 'wartet auf den Rest');
  send('1XYZ'); run(900);
  assert.equal(session.phase, 'falsch');
  assert.equal(session.reason, 'timing');
  assert.equal(session.tries[0].given, 'GM1XYZ');
  assert.equal(session.tries[0].timing[2], 'weit');
  assert.ok(session.tries[0].gaps[2] > 9);
});

test('Hört das Geben mitten im Rufzeichen auf, endet die Antwort nach drei Wortabständen, nach einem falschen Zeichen nach einem', () => {
  const dit = ditMs(15);
  for (const [text, dits] of [['GM', 21], ['GN', 7], ['GM1XYZ', 7]]) {
    const { session, run, send } = setup(['GM1XYZ', 'X']);
    session.start(); run(1001);
    send(text); run((dits - 4) * dit);
    assert.equal(session.phase, 'geben', text);
    run(3 * dit);
    assert.notEqual(session.phase, 'geben', text);
  }
});
