import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReference, activatorCall, understand, Activation, evaluate } from '../js/activator.js';
import { recommend } from '../js/scoring.js';
import { encode, ditMs, schedule } from '../js/morse.js';
import { NOTE } from '../js/decoder.js';
import { arrange } from '../js/audio.js';
import { plainReference, referenceFor } from '../js/referenzen.js';

const quiet = { hz: 600, extraGap: 0, qsb: 'ohne', qrm: 'ohne' };

class Clock {
  t = 0; jobs = new Map(); id = 0;
  now() { return this.t; }
  after(ms, fn) { this.jobs.set(++this.id, { at: this.t + ms, fn }); return this.id; }
  cancel(id) { this.jobs.delete(id); }
}

function setup(options = {}) {
  const clock = new Clock();
  const sent = [];
  let qrt = 0;
  const a = new Activation({
    own: 'HB9ABC/P', wpm: 18, hz: 600, clock, hour: 12, stop() {}, onQrt: () => qrt++,
    play: (text, how, done) => { sent.push({ text, ...how }); clock.after(typeof text === 'string' ? schedule(text, how.wpm).duration : arrange(text, quiet).end, done); }, ...options,
  });
  const run = (ms) => {
    for (const end = clock.t + ms; clock.t < end;) {
      clock.t++;
      for (const [id, job] of [...clock.jobs]) if (job.at <= clock.t && clock.jobs.delete(id)) job.fn();
      if (clock.t % 10 === 0) a.poll();
    }
  };
  const give = (text, wpm = 18) => {
    const dit = Math.round(ditMs(wpm));
    for (const c of text) {
      if (c === ' ') { run(4 * dit); continue; }
      for (const el of encode(c)) {
        const note = el === '-' ? NOTE.DAH : NOTE.DIT;
        a.key(note, true, clock.t); run(el === '-' ? 3 * dit : dit);
        a.key(note, false, clock.t); run(dit);
      }
      run(2 * dit);
    }
  };
  /** Geben und warten, bis der Chaser geantwortet hat */
  const talk = (text) => { const n = sent.length; give(text); for (let i = 0; i < 1200 && (sent.length === n || a.hearing); i++) run(50); return sent.length > n ? sent.at(-1).text : null; };
  return { a, clock, sent, run, give, talk, ended: () => qrt };
}

test('Referenz: SOTA und POTA am Format erkannt', () => {
  assert.deepEqual(parseReference(' hb/be-105 '), { program: 'SOTA', ref: 'HB/BE-105' });
  assert.deepEqual(parseReference('HB/BE 105'), { program: 'SOTA', ref: 'HB/BE-105' });
  assert.deepEqual(parseReference('W7W/KG-001'), { program: 'SOTA', ref: 'W7W/KG-001' });
  assert.deepEqual(parseReference('ch-0123'), { program: 'POTA', ref: 'CH-0123' });
  assert.deepEqual(parseReference('US-12345'), { program: 'POTA', ref: 'US-12345' });
  for (const bad of ['', 'HB/BE', 'HB/BE-1', 'CH-123', 'HB9ABC', 'HB/BE-1055', 'CH--0123']) assert.equal(parseReference(bad), null, bad);
});

test('Rufzeichen: /P und Präfix im Ausland', () => {
  const base = { portable: true, abroad: false, prefix: 'DL/' };
  assert.equal(activatorCall('hb9abc', base), 'HB9ABC/P');
  assert.equal(activatorCall('HB9ABC/P', { ...base, portable: false }), 'HB9ABC');
  assert.equal(activatorCall('HB9ABC', { ...base, abroad: true, prefix: 'f' }), 'F/HB9ABC/P');
  assert.equal(activatorCall('HB9ABC', { ...base, abroad: true, prefix: '' }), '');
  assert.equal(activatorCall('', base), '');
});

test('Verstehen: Schlüsselteile in beliebiger Reihenfolge, auch mit falschen Abständen', () => {
  const u = (t) => understand(t, 'HB9ABC/P', 'DL1XYZ');
  assert.equal(u('DL1XYZ GA UR 559 559 BK').report, '559');
  assert.ok(u('DL1XYZ GA UR 559 559 BK').called);
  assert.equal(u('DL1 XYZ UR559559BK').report, '559');
  assert.ok(u('DL1 XYZ UR559559BK').called);
  assert.equal(u('DL1XYZ 5NN').report, '599');
  assert.equal(u('DL1XYZ TNX ENN BK').report, '599');
  for (const t of ['?', 'DL1?', '?XYZ', 'AGN', 'PSE AGN', 'DL1XYZ?']) assert.ok(u(t).query, t);
  for (const t of ['TU 73 DE HB9ABC/P EE', 'R', 'TU73EE', 'RR', 'CFM TU', 'E E']) { assert.ok(u(t).bye, t); assert.ok(!u(t).query && !u(t).report && !u(t).otherCall, t); }
  assert.ok(u('DL1XYA UR 559 BK').otherCall && !u('DL1XYA UR 559 BK').called);
  for (const t of ['R 5NN 73 BK', 'GA UR 559 BK', 'R5NN BK', '599BK']) assert.ok(!u(t).otherCall, t);
  assert.ok(u('CQ SOTA DE HB9ABC/P K').cq && !u('CQ SOTA DE HB9ABC/P K').otherCall);
  assert.ok(u('QRS PSE').qrs && u('QRT').qrt);
  assert.ok(u('S52NNN GA').otherCall && !u('S52NNN GA').report);
  assert.ok(u('59NC GA UR 559').otherCall && u('59NC GA UR 559').report === '559' && u('59NBK').report === '599');
  assert.ok(!understand('XX1CQA 559', 'HB9ABC/P', 'XX1CQA').cq);
  assert.ok(!understand('XX1AGN 559', 'HB9ABC/P', 'XX1AGN').query);
});

test('Ganzes QSO nach 8.1, der Chaser hält sich an Tempo und Regeln', () => {
  for (let i = 0; i < 25; i++) {
    const { a, sent, talk, ended, give, run } = setup();
    const call = talk('CQ SOTA DE HB9ABC/P K');
    assert.equal(call, a.qsos[0].call);
    assert.match(talk(`${call} GA UR 559 559 BK`), /(\d\d\d|5NN) \1/);
    assert.equal(a.stage, 'rapport');
    assert.match(talk('TU 73 DE HB9ABC/P EE'), /EE$/);
    assert.equal(a.stage, 'frei');
    assert.equal(a.qsos[0].given, '559');
    assert.equal(a.qsos[0].queries, 0);
    assert.ok(sent.every((x) => x.wpm >= 15 && x.wpm <= 18 && Math.abs(x.hz - 600) <= 60));
    give('QRT'); run(3000);
    assert.equal(ended(), 1);
    assert.equal(a.stage, 'ende');
  }
});

test('Rückfragen zählen, QRS nicht, danach 3 WPM langsamer', () => {
  const { a, sent, talk } = setup();
  const call = talk('CQ CQ POTA DE HB9ABC/P K');
  assert.equal(talk('?'), call);
  assert.equal(talk(`${call.slice(0, 4)}?`), call);
  assert.equal(a.qsos[0].queries, 2);
  const before = sent.at(-1).wpm;
  assert.equal(talk('QRS'), call);
  assert.equal(sent.at(-1).wpm, before - 3);
  assert.equal(a.qsos[0].queries, 2);
  const report = talk(`${call} UR 5NN 5NN BK`).match(/\d\d\d|5NN/)[0];
  assert.equal(talk('AGN'), `${report} ${report} BK`);
  assert.equal(a.qsos[0].queries, 3);
  assert.equal(a.qsos[0].given, '599');
});

test('Falsches Rufzeichen vor dem Rapport: Der Chaser wiederholt nur seines, bis es stimmt', () => {
  for (let i = 0; i < 20; i++) {
    const { a, talk } = setup({ wpm: 18 });
    const call = talk('CQ SOTA DE HB9ABC/P K');
    const changed = call.slice(0, -1) + (call.endsWith('X') ? 'Q' : 'X');
    for (const wrong of ['OK9ZZZ', changed, [...changed].join('  '), call.slice(1, -1)]) {
      if (/^[1-5][1-9N]N$/.test(wrong)) continue; // Ein Rest wie 54N oder 1NN ist von einem Rapport nicht zu unterscheiden
      assert.equal(talk(`${wrong} GA UR 559 559 BK`), call, `${call}: ${a.text}`);
      assert.equal(a.stage, 'gerufen');
      assert.equal(a.qsos[0].given, null);
    }
    assert.equal(a.qsos[0].queries, 0);
    assert.match(talk(`${call} GA UR 579 579 BK`), /^(R|TU) /);
    assert.equal(a.stage, 'rapport');
    assert.equal(a.qsos[0].given, '579');
  }
});

test('Grussformeln vor dem Rapport gelten nicht als falsches Rufzeichen', () => {
  for (const t of ['UR 559 BK', 'GA UR 559', 'G A U R 55 9 BK', 'R TU UR RST 559', 'GT UR 559', 'DE HB9ABC/P 559']) {
    const h = understand(t, 'HB9ABC/P', 'DL1XYZ');
    assert.ok(h.report === '559' && !h.strange && !h.otherCall, t);
  }
});

test('Pause mitten im Durchgang: Wer weitergibt, wird nicht unterbrochen', () => {
  const { sent, give, run, talk } = setup();
  const call = talk('CQ SOTA DE HB9ABC/P K');
  const n = sent.length;
  give(call); run(1500); give('UR 559'); run(1500); give('559 BK');
  assert.equal(sent.length, n);
  run(3000);
  assert.equal(sent.length, n + 1);
});

test('Ohne Antwort ruft der Chaser nochmals und gibt dann auf, ein CQ holt den nächsten', () => {
  const { a, sent, run, talk } = setup();
  const call = talk('CQ SOTA DE HB9ABC/P K');
  run(70000);
  assert.equal(sent.filter((x) => x.text === call).length, 4);
  assert.equal(a.stage, 'frei');
  assert.ok(a.gaveUp);
  assert.equal(a.qsos.length, 0);
  assert.ok(talk('CQ SOTA DE HB9ABC/P K'));
});

test('Nach dem Loggen kommt der nächste Chaser von selbst, aber nicht während des Schreibens', () => {
  const { a, sent, run, talk } = setup();
  const call = talk('CQ SOTA DE HB9ABC/P K'); talk(`${call} 559 BK`); talk('TU 73 EE');
  const n = sent.length;
  run(30000);
  assert.equal(sent.length, n); // noch nicht geloggt
  a.saved(1);
  for (let i = 0; i < 10; i++) { run(3000); a.typing(); }
  assert.equal(sent.length, n);
  run(9000);
  assert.equal(sent.length, n + 1);
  assert.notEqual(sent.at(-1).text, call);
});

test('Pause der Übung: Die Ausgabe beginnt von vorn, die Zeit steht still', () => {
  const { a, clock, sent, run, give } = setup();
  give('CQ SOTA DE HB9ABC/P K');
  while (!a.hearing) run(10);
  a.setPaused(true);
  const { duration } = a;
  run(60000);
  assert.equal(a.duration, duration);
  assert.equal(sent.length, 1);
  a.setPaused(false);
  while (a.hearing) run(100);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].text, sent[0].text);
  assert.equal(a.hearing, false);
  assert.ok(clock.t > 0);
});

test('Auswertung: Fehler werden benannt, nur richtige QSOs zählen', () => {
  const q = (call, given, received, queries = 0) => ({ call, given, received, queries });
  const qsos = [q('DL1XYZ', '559', '579'), q('OE5ABC', '559', '599'), q('F6ABC', '559', '559', 1), q('SP9ABC', '599', '579'), q('G4XYZ', '559', '559'), q('I1ABC', null, null)];
  const e = (call, given, received) => ({ call, given, received });
  const log = [e('DL1XYZ', '559', '579'), e('OE5ABD', '559', '599'), e('F6ABC', '559', '559'), e('SP9ABC', '5NN', '559'), e('DL1XYZ', '559', '579'), e('I1ABC', '559', '559')];
  const r = evaluate({ log, qsos, wpm: 15, program: 'SOTA' });
  assert.deepEqual(r.entries.map((x) => x.errors.join()), ['', 'ruf', '', 'emp', 'doppelt', 'keins']);
  assert.deepEqual(r.entries.map((x) => x.points), [83, 0, 67, 0, 0, 0]);
  assert.equal(r.entries[1].qso.call, 'OE5ABC');
  assert.deepEqual(r.missing, ['G4XYZ']);
  assert.equal(r.right, 2);
  assert.equal(r.success, false);
  assert.equal(r.points, 150);
  const good = evaluate({ log: ['A1A', 'A1B', 'A1C', 'A1D'].map((c) => e(c, '599', '599')), qsos: ['A1A', 'A1B', 'A1C', 'A1D'].map((c) => q(c, '599', '599')), wpm: 18, program: 'SOTA' });
  assert.ok(good.success);
  assert.equal(good.points, 500);
});

test('Straight Key klingt leicht unregelmässig, Paddles exakt', () => {
  const lengths = (swing) => new Set(schedule('EEEEEE', 18, 0, swing).tones.map((t) => t.length));
  assert.equal(lengths(0).size, 1);
  assert.ok(lengths(0.12).size > 3);
  assert.ok([...lengths(0.12)].every((l) => Math.abs(l / ditMs(18) - 1) <= 0.1201));
});

test('Die Tempo-Empfehlung stützt sich nur auf das Rufzeichen-Training', () => {
  const training = { complete: true, rate: 1, wpm: 15, qsb: 'ohne', qrm: 'ohne' };
  const activation = { type: 'activator', complete: true, wpm: 15, points: 400 };
  assert.equal(recommend([training, activation, activation], 18), null);
  assert.deepEqual(recommend([training, training, activation, training, activation], 18), { wpm: 16 });
});

test('Der Eintrag ins Log schliesst das QSO auch ohne TU 73 ab, der nächste Chaser kommt', () => {
  const { a, sent, run, talk } = setup();
  const call = talk('CQ SOTA DE HB9ABC/P K'); talk(`${call} 559 BK`);
  assert.equal(a.stage, 'rapport');
  const n = sent.length;
  run(30000);
  assert.equal(sent.length, n); // noch nicht geloggt
  a.saved(1);
  run(7000);
  assert.equal(sent.length, n);
  run(1500);
  assert.equal(sent.length, n + 1);
  assert.equal(a.qsos.length, 2);
  assert.equal(sent.at(-1).text, a.qsos[1].call);
});

test('S2S? und P2P? zählen nicht als Rückfrage, ein ? daneben schon', () => {
  const { a, talk } = setup();
  const call = talk('CQ SOTA DE HB9ABC/P K');
  assert.equal(talk('S2S?'), call);
  assert.equal(talk('P2P ?'), call);
  assert.equal(a.qsos[0].queries, 0);
  talk(`${call} 559 S2S? BK`);
  talk('S2S?');
  assert.equal(a.qsos[0].queries, 0);
  talk('S2S? AGN');
  assert.equal(a.qsos[0].queries, 1);
});

test('Rapport mit zu grossen Abständen wird erkannt, 73 ist kein Rapport', () => {
  const u = (t) => understand(t, 'HB9ABC/P', 'DL1XYZ');
  for (const t of ['DL1XYZ UR 55 9 BK', 'DL1XYZ 5 5 9', 'DL1 XYZ UR 5 59 5 59 BK']) assert.equal(u(t).report, '559', t);
  assert.equal(u('DL1XYZ 5 NN BK').report, '599');
  for (const t of ['TU 73', 'TU 73 73 EE', 'DL1XYZ K', 'DL1XYZ DE HB9ABC K', 'TU 73 DE HB9ABC EE']) assert.equal(u(t).report, null, t);
  assert.ok(!u('DL1XYZ DE HB9ABC K').otherCall && u('DE HB9ABC').ownHeard);
});

test('Nur das Rufzeichen zurückgegeben: Der Chaser fragt einmal nach dem Rapport und macht dann weiter', () => {
  for (const extra of ['', ' K', ' BK', ' DE HB9ABC/P K', ' GA']) {
    const { a, talk } = setup();
    const call = talk('CQ SOTA DE HB9ABC/P K');
    assert.equal(talk(call + extra), 'R RST? BK');
    assert.ok(a.noReport);
    assert.match(talk('UR 559 559 BK'), /\d\d\d|5NN/);
    assert.equal(a.qsos[0].given, '559');
    assert.equal(a.stage, 'rapport');
  }
  const { a, talk } = setup();
  const call = talk('CQ SOTA DE HB9ABC/P K');
  talk(call);
  assert.match(talk(call), /\d\d\d|5NN/);
  assert.equal(a.stage, 'rapport');
  assert.equal(a.qsos[0].given, null);
});

test('Unklarer Schluss: Der Chaser fragt nur einmal nach', () => {
  const { a, talk } = setup();
  const call = talk('CQ SOTA DE HB9ABC/P K');
  talk(`${call} 559 BK`);
  assert.equal(talk('VVV'), 'AGN? BK');
  assert.equal(talk('VVV'), '73 EE');
  assert.equal(a.stage, 'frei');
});

test('Vorname: nur auf Wunsch, passt zum Chaser und lässt sich morsen', async () => {
  const { firstName, morseName } = await import('../js/vornamen.js');
  const { generateCallsign } = await import('../js/callsigns.js');
  assert.equal(morseName('René'), 'RENE');
  assert.equal(morseName('Jürg Meier'), 'JUERG');
  for (let i = 0; i < 3000; i++) {
    const name = firstName(generateCallsign());
    assert.match(name, /^[A-Z][a-z]{3,}$/);
    assert.doesNotMatch(name.toUpperCase(), /(K|EE|AGN)$/);
    // Der Name darf den Rapport, das Rufzeichen und den Schluss nicht verfälschen
    const u = understand(`DL1XYZ GM ${name} UR 559 559 BK`, 'HB9ABC/P', 'DL1XYZ', name);
    assert.ok(u.named && u.called && u.report === '559' && !u.query && !u.otherCall && !u.strange, name);
    const end = understand(`TU 73 ${name} EE`, 'HB9ABC/P', 'DL1XYZ', name);
    assert.ok(end.bye && end.named && !end.query && !end.report, name);
  }
  const { a, talk } = setup();
  talk('CQ SOTA DE HB9ABC/P K');
  assert.equal(a.qsos[0].name, '');
});

test('Mit Namen begrüsst: Der Chaser grüsst mit dem Namen aus dem Profil zurück', () => {
  for (const [userName, start] of [['René', 'R GM RENE UR'], ['', 'R TNX UR']]) {
    const { a, talk } = setup({ names: true, userName, hour: 9 });
    const call = talk('CQ SOTA DE HB9ABC/P K');
    const [qso] = a.qsos;
    const reply = talk(`${call} GM ${qso.name.toUpperCase()} UR 559 559 BK`);
    assert.equal(reply, `${start} ${a.chaser.report} ${a.chaser.report} BK`);
    assert.equal(qso.given, '559');
    talk(`TU 73 ${qso.name.toUpperCase()} EE`);
    assert.equal(a.stage, 'frei');
    assert.ok(evaluate({ log: [{ call, given: '559', received: qso.received }], qsos: a.qsos, wpm: 18, program: 'SOTA' }).entries[0].ok);
  }
  // Ohne Namen bleibt alles wie bisher
  const { a, talk } = setup({ names: true, userName: 'René' });
  const call = talk('CQ SOTA DE HB9ABC/P K');
  assert.equal(talk(`${call} UR 559 559 BK`), a.chaser.reply);
});

test('Extrapunkte: 10 für den richtig getasteten Namen, einmal pro richtig geloggtem QSO', () => {
  const play = (first, last, { wpm = 18, given = '559', pileup = 'kein' } = {}) => {
    const { a, talk } = setup({ names: true, pileup });
    talk('CQ SOTA DE HB9ABC/P K');
    const { call, name } = a.chaser ?? a.crowd[0];
    const fill = (text) => text.replace('NAME', name.toUpperCase()).replace('CALL', call);
    talk(fill(first));
    const { received } = a.qsos.at(-1);
    talk(fill(last));
    return evaluate({ log: [{ call, given, received }], qsos: a.qsos, wpm, program: 'SOTA' });
  };
  const points = (...args) => play(...args).points;
  assert.equal(points('CALL UR 559 559 BK', 'TU 73 EE'), 100, 'ohne Namen kein Abzug');
  assert.equal(points('CALL GM NAME UR 559 559 BK', 'TU 73 EE'), 110, 'bei der Begrüssung');
  assert.equal(points('CALL UR 559 559 BK', 'TU 73 NAME EE'), 110, 'beim Abschied');
  assert.equal(points('CALL UR 559 559 BK', 'TU 73 NAME QRT'), 110, 'zusammen mit QRT');
  assert.equal(points('CALL GM NAME UR 559 559 BK', 'TU 73 NAME EE'), 110, 'nur einmal');
  assert.equal(points('CALL GM XQXQ UR 559 559 BK', 'TU 73 EE'), 100, 'falscher Name');
  assert.equal(points('CALL GM NAME UR 559 559 BK', 'TU 73 EE', { given: '579' }), 0, 'falsch geloggt');
  assert.equal(points('CALL GM NAME UR 559 559 BK', 'TU 73 EE', { wpm: 15 }), 93, 'unabhängig vom Tempo');
  assert.equal(points('CALL GM NAME UR 559 559 BK', 'TU 73 EE', { pileup: '4' }), 110, 'im Pile-up');
});

const calls = (sent) => sent.map((c) => c.text);

test('Pile-up: alle rufen, einer wird ausgewählt, die anderen warten', () => {
  for (const [pileup, least, most] of [['2', 2, 2], ['4', 4, 4], ['chaos', 6, 10]]) {
    const { a, talk, sent } = setup({ pileup });
    const first = talk('CQ SOTA DE HB9ABC/P K');
    assert.ok(first.length >= least && first.length <= most, `${pileup}: ${first.length}`);
    assert.equal(new Set(first.map((c) => c.hz)).size, first.length);
    assert.equal(a.qsos.length, 0);
    if (pileup !== 'chaos') assert.ok(first.every((c) => c.wpm <= 18 && c.wpm >= 15));
    else assert.ok(first.some((c) => c.wpm > 18) && first.every((c) => c.wpm <= 23));
    const wanted = a.crowd.at(-1).call;
    const answer = talk(`${wanted} UR 559 559 BK`);
    assert.ok(answer[0].text.includes(a.chaser.report), answer[0].text);
    assert.equal(a.qsos.length, 1);
    assert.equal(a.qsos[0].call, wanted);
    assert.equal(a.qsos[0].given, '559');
    const waiting = a.crowd.filter((c) => c.call !== wanted).map((c) => c.call);
    const count = sent.length;
    talk('TU 73 QRZ? K');
    while (a.crowd.some((c) => c.call === wanted) || a.stage !== 'gerufen') run(500);
    const heard = sent.slice(count).flatMap((x) => calls(x.text)).join(' ');
    assert.ok(!heard.includes(wanted), heard);
    assert.ok(waiting.every((c) => heard.includes(c)), heard);
    assert.equal(a.crowd.length >= least && a.crowd.length <= most, true);
  }
});

test('Pile-up: Teil eines Rufzeichens, «?» und keine Übereinstimmung', () => {
  const { a, talk, give, run, sent } = setup({ pileup: '4' });
  talk('CQ SOTA DE HB9ABC/P K');
  const crowd = ['DL1XYZ', 'OK2ABC', 'F5DEF', 'DL7ABC'];
  a.crowd.forEach((c, i) => { c.call = crowd[i]; });
  assert.deepEqual(calls(talk('DL?')).sort(), ['DL1XYZ', 'DL7ABC']);
  assert.equal(a.qsos.length, 0);
  assert.equal(talk('?').length, 4);
  assert.deepEqual(calls(talk('?XYZ')), ['DL1XYZ']);
  assert.equal(a.qsos.length, 1);
  assert.deepEqual(calls(talk('OK2?')), ['OK2ABC']);
  assert.deepEqual(a.qsos.map((q) => q.call), ['OK2ABC']);
  const before = sent.length;
  give('W7?');
  run(3000);
  assert.equal(sent.length, before);
  assert.ok(a.nobody);
  run(20000);
  assert.ok(talk('F5DEF UR 5NN BK')[0].text.length > 0);
  assert.equal(a.qsos.at(-1).call, 'F5DEF');
});

test('Pile-up verstummt beim ersten Tastendruck, die Eingabe zählt von Anfang an', () => {
  let stopped = 0;
  const { a, give, run, sent } = setup({ pileup: '4', stop: () => stopped++ });
  give('CQ SOTA DE HB9ABC/P K');
  while (!a.hearing) run(10);
  run(1500);
  assert.ok(a.hearing);
  const { call } = a.crowd[2];
  a.key(NOTE.DIT, true, 0); // Berührung: sofort still
  assert.equal(stopped, 1);
  assert.equal(a.hearing, false);
  a.key(NOTE.DIT, false, 0);
  a.keyer.clear();
  give(`${call} UR 559 559 BK`);
  assert.equal(a.text.trim(), `${call} UR 559 559 BK`);
  for (let i = 0; i < 100 && sent.length < 2; i++) run(50);
  assert.equal(a.chaser.call, call);
  assert.equal(a.stage, 'rapport');
});

test('Einzelner Chaser: gibt zu Ende, eine zu frühe Eingabe geht nicht verloren', () => {
  for (const pileup of ['kein', '4']) {
    let stopped = 0;
    const { a, give, run, talk, sent } = setup({ pileup, stop: () => stopped++ });
    talk('CQ SOTA DE HB9ABC/P K');
    give(`${(a.chaser ?? a.crowd[0]).call} UR 559 559 BK`);
    const n = sent.length;
    while (sent.length === n) run(10);
    run(300);
    give('TU 73');
    assert.equal(stopped, 0);
    assert.ok(a.hearing);
    assert.equal(a.text.trim(), 'TU 73');
    while (a.hearing) run(10);
    assert.ok(a.qsos[0].received);
    run(15000);
    assert.equal(a.stage, 'frei');
  }
});

// ---- S2S und P2P ----

/** Aktivierung, in der jeder Chaser selbst aktiviert */
function s2s(options = {}) {
  const all = setup({ s2s: true, program: 'SOTA', ref: 'DL/AL-001', ...options });
  all.a.drawPortable = () => true;
  return all;
}
const OWN = 'REF DL/AL 001 DL/AL 001';

test('Referenzen: Format und Land passen zum Rufzeichen', () => {
  for (const [call, sota, pota] of [['HB9ABC', /^HB\/[A-Z]{2}-\d{3}$/, /^CH-\d{4}$/], ['DK2ABC', /^DL\//, /^DE-/], ['OE5ABC', /^OE\//, /^AT-/], ['GM4ABC', /^GM\//, /^GB-/], ['IZ3XYZ', /^I\//, /^IT-/], ['S52ABC', /^S5\//, /^SI-/], ['K1ABC', null, /^US-\d{4}$/]]) {
    for (let i = 0; i < 50; i++) {
      const a = referenceFor(call, 'SOTA'), b = referenceFor(call, 'POTA');
      if (sota) { assert.match(a, sota); assert.equal(parseReference(a).program, 'SOTA'); } else assert.equal(a, null);
      assert.match(b, pota); assert.equal(parseReference(b).program, 'POTA');
    }
  }
  for (const t of ['hb/be 105', 'HB/BE105', 'HB/BE-105']) assert.equal(plainReference(t), 'HB/BE-105');
  assert.equal(plainReference('ch 0123'), 'CH-0123');
});

test('S2S: ganzer Ablauf, auch als P2P', () => {
  for (const program of ['SOTA', 'POTA']) {
    const ref = program === 'SOTA' ? 'DL/AL-001' : 'DE-0123';
    const { a, talk, sent, run } = s2s({ program, ref });
    const call = talk(`CQ ${program} DE HB9ABC/P K`);
    assert.match(call, program === 'SOTA' ? /^\S+\/P S2S$/ : /^\S+\/P P2P$/);
    const spoken = ref.replace('-', ' ');
    const answer = talk(`${a.chaser.call} GM 559 559 ${program === 'SOTA' ? 'S2S' : 'P2P'} REF ${spoken} ${spoken} BK`);
    const theirs = a.qsos[0].ref.replace('-', ' ');
    assert.ok(answer.endsWith(`REF ${theirs} ${theirs} BK`), answer);
    assert.equal(sent.at(-1).slow, theirs);
    assert.equal(a.qsos[0].given, '559');
    assert.match(a.qsos[0].received, /^[1-5][1-9]{2}$/);
    assert.match(talk('BK CFM TU S2S 73 HB9ABC/P EE'), /EE$/);
    run(500);
    assert.equal(a.stage, 'frei');
    assert.equal(a.qsos[0].queries, 0);
  }
});

test('S2S: fehlende oder falsche Referenz und fehlende Bestätigung, nie endlos', () => {
  const { a, talk, run } = s2s();
  talk('CQ SOTA DE HB9ABC/P K');
  assert.equal(talk(`${a.chaser.call} UR 559 559 BK`), 'R REF? BK');
  assert.equal(a.qsos[0].received, null);
  assert.equal(talk('REF DL/AL 155 DL/AL 155 BK'), 'REF? BK');
  assert.equal(a.qsos[0].given, '559', 'Die falsche Referenz ist kein Rapport');
  assert.match(talk(`${OWN} BK`), /REF .* BK$/);
  assert.equal(talk('TU 73'), 'CFM? BK');
  assert.match(talk('R'), /EE$/);
  run(500);
  assert.equal(a.stage, 'frei');
  assert.equal(a.qsos[0].queries, 0);

  const b = s2s();
  b.talk('CQ SOTA DE HB9ABC/P K');
  b.talk(`${b.a.chaser.call} UR 559 559 BK`);
  for (let i = 0; i < 6 && b.a.stage !== 'frei'; i++) { b.talk('TU 73'); b.run(500); }
  assert.equal(b.a.stage, 'frei');
});

test('S2S: REF?, NR? und ? zählen als Rückfrage', () => {
  const { a, talk, sent } = s2s();
  talk('CQ SOTA DE HB9ABC/P K');
  talk(`${a.chaser.call} UR 559 559 ${OWN} BK`);
  const ref = a.qsos[0].ref.replace('-', ' ');
  const number = ref.split(' ')[1];
  assert.equal(talk('REF?'), `REF ${ref} ${ref} BK`);
  assert.equal(talk('REF AGN'), `REF ${ref} ${ref} BK`);
  assert.equal(talk('NR?'), `NR ${number} ${number} BK`);
  assert.equal(sent.at(-1).slow, number);
  assert.ok(talk('?').endsWith(`REF ${ref} ${ref} BK`));
  assert.equal(a.qsos[0].queries, 4);
});

test('S2S im dichten Pile-up: erst nach dem Rapport angesagt', () => {
  const { a, talk, run } = s2s({ pileup: '4' });
  talk('CQ SOTA DE HB9ABC/P K');
  const chaser = a.crowd[0];
  chaser.portable.announced = false;
  const reply = talk(`${chaser.call} 559 BK`)[0].text;
  const ref = chaser.portable.ref.replace('-', ' ');
  assert.equal(reply, `R ${chaser.report} S2S REF ${ref} ${ref} BK`);
  assert.match(talk(`R S2S MY ${OWN} TU 73`)[0].text, /EE$/);
  assert.equal(a.qsos[0].call, chaser.call);
  run(500);
});

test('QRZ S2S?: nur wer selbst aktiviert, ruft', () => {
  const { a, talk, give, run, sent } = setup({ pileup: '4', s2s: true, program: 'SOTA', ref: 'DL/AL-001' });
  talk('CQ SOTA DE HB9ABC/P K');
  const n = a.crowd.findIndex((c) => c.portable);
  if (n < 0) { a.crowd[0].portable = { ref: 'HB/BE-105', announced: false }; a.crowd[0].call = 'HB9ZZZ/P'; }
  a.crowd.filter((c) => c.portable).slice(1).forEach((c) => { c.portable = undefined; });
  const wanted = a.crowd.find((c) => c.portable);
  assert.deepEqual(talk('S2S?').map((c) => c.text), [`${wanted.call} S2S`]);
  a.crowd.forEach((c) => { c.portable = undefined; });
  a.unselect();
  const before = sent.length;
  give('S2S?'); run(3000);
  assert.equal(sent.length, before);
  assert.equal(a.nobody, 's2s');
});

test('S2S: rund jeder fünfte Chaser, ohne die Einstellung keiner', () => {
  const { a } = setup({ s2s: true, program: 'SOTA', ref: 'DL/AL-001' });
  assert.equal(Array.from({ length: 100 }, () => a.newChaser()).filter((c) => c.portable).length, 20);
  const { a: b } = setup();
  assert.ok(Array.from({ length: 100 }, () => b.newChaser()).every((c) => !c.portable));
});

test('Auswertung mit Referenz', () => {
  const q = (call, ref) => ({ call, given: '559', received: '579', queries: 0, ref });
  const e = (call, ref) => ({ call, given: '559', received: '579', ref });
  const { entries, right, portable } = evaluate({ log: [e('HB9AAA/P', 'hb/be 105'), e('HB9BBB/P', 'HB/BE-106'), e('HB9CCC/P', ''), e('DL1XYZ', ''), e('DL2XYZ', 'DL/AL-001')],
    qsos: [q('HB9AAA/P', 'HB/BE-105'), q('HB9BBB/P', 'HB/BE-105'), q('HB9CCC/P', 'HB/BE-105'), q('DL1XYZ', null), q('DL2XYZ', null)], wpm: 18, program: 'SOTA' });
  assert.deepEqual(entries.map((x) => x.errors), [[], ['ref'], ['ref'], [], ['ohneRef']]);
  assert.equal(right, 2);
  assert.equal(portable, 1, 'Nur richtige S2S zählen');
});

test('Referenz kommt 2 WPM langsamer als der Rest', () => {
  const plain = schedule('REF HB/BE 105 BK', 18), slow = schedule('REF HB/BE 105 BK', 18, 0, 0, 'HB/BE 105');
  assert.equal(slow.tones[0].length, plain.tones[0].length);
  assert.ok(Math.abs(slow.tones[9].length / plain.tones[9].length - 18 / 16) < 1e-9);
  assert.equal(slow.tones.at(-1).length, plain.tones.at(-1).length);
});

test('Anzeige RX/TX: TX ohne Flackern beim Geben, RX beim Chaser, sonst aus', () => {
  const { a, clock, run, give } = setup();
  assert.equal(a.band, 'still');
  const seen = new Set();
  a.onChange = () => seen.add(a.band);
  const poll = a.poll.bind(a);
  a.poll = () => { poll(); seen.add(a.band); };
  a.key(NOTE.DIT, true, clock.t); run(60); a.key(NOTE.DIT, false, clock.t); run(60);
  seen.clear();
  give('CQ SOTA DE HB9ABC/P K');
  assert.deepEqual([...seen], ['tx']);
  seen.clear();
  for (let i = 0; i < 200 && !a.hearing; i++) run(50);
  assert.deepEqual([...seen], ['tx', 'still', 'rx']);
  a.setPaused(true);
  assert.equal(a.band, 'still');
  a.setPaused(false);
  assert.equal(a.band, 'rx');
  a.key(NOTE.DIT, true, clock.t);
  assert.equal(a.band, 'tx');
});

for (const wpm of [12, 20]) {
  test(`Anzeige TX bei ${wpm} WPM: bleibt im Wortabstand an, geht 8 Punktlängen nach dem letzten Zeichen aus`, () => {
    const { a, clock, run } = setup({ keyWpm: wpm });
    const dit = ditMs(wpm);
    a.key(NOTE.DAH, true, clock.t); run(3 * dit); a.key(NOTE.DAH, false, clock.t);
    run(7.5 * dit);
    assert.equal(a.band, 'tx');
    run(dit);
    assert.equal(a.band, 'still');
  });
}
