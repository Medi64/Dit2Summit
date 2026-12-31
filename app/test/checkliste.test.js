// Die Tests der Testcheckliste, soweit sie ohne Ohr und Hand gehen. Die Nummern sind dieselben.
// Ein unsichtbares Chrome bedient die ganze App, das Interface ist nachgebildet. Aufbau: bedienung/browser.js und bedienung/seite.js.
// Nur von Hand prüfbar bleiben 1.5, 2.1, 2.3, 2.5 und 4.2. Bei den mit «teilweise» bezeichneten fehlt der Klang oder der echte Kontakt.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Browser, CHROME } from './bedienung/browser.js';

const skip = CHROME ? false : 'Google Chrome fehlt';
const CC = { SIDETONE: 7, WPM: 20, SWAP: 23, NOISE: 28 };
const NOTE_ON = 0x90;
const CONTROL = 0xb0;

let browser;
before(async () => { if (CHROME) browser = await Browser.launch(); });
after(() => browser?.close());

/** Ein Test der Checkliste: öffnet die App mit eigenen Daten und prüft am Schluss, dass sie nirgends abgestürzt ist */
const check = (name, data, run) => test(name, { skip, timeout: 120000 }, async (t) => {
  const page = await browser.open(data);
  try {
    await run(page, t);
    assert.deepEqual(await page.errors(), [], 'Fehler in der App');
  } finally { await page.close(); }
});

const values = (messages, controller) => messages.filter(([s, n]) => s === CONTROL && n === controller).map((m) => m[2]);

// ---- Rufzeichen-Training ----

const phase = {
  geben: () => document.querySelector('.ph')?.dataset.p === 'geben',
  hoeren: () => document.querySelector('.ph')?.dataset.p === 'hoeren',
  richtig: () => document.querySelector('.ph')?.dataset.p === 'richtig',
  falsch: () => document.querySelector('.ph')?.dataset.p === 'falsch',
  loesung: () => document.querySelector('.ph')?.dataset.p === 'loesung',
  pause: () => document.querySelector('.ph')?.dataset.p === '',
};

async function startBlock(page) {
  await page.click('.mainnav [data-zu=bereit]');
  await page.click('[data-zu=block]');
  await page.mark();
  await page.click('[data-tu=los]');
}

/** Hört ein Rufzeichen bis zum Ende und gibt es zurück */
async function listen(page) {
  await page.until(phase.geben);
  const calls = (await page.heard()).filter((p) => p.voice === 0); // die anderen Stimmen sind QRM
  await page.mark();
  assert.equal(calls.length, 1, 'genau ein Rufzeichen');
  return calls[0].text;
}

/** Aufschreiben, Enter, geben */
async function answer(page, call, options) {
  await page.type(call);
  await page.press('Enter');
  await page.key(call, options);
}

const number = (page) => page.text('.nr');
const repetitions = (page) => page.text('.reps span');

check('1.1 Richtig aufgeschrieben und gegeben: «Richtig» mit Punkten, dann das nächste Rufzeichen', {}, async (page) => {
  await startBlock(page);
  const call = await listen(page);
  await answer(page, call);
  await page.until(phase.richtig);
  assert.match(await page.text('.hinweis'), /^\+\d+ Punkte, auf Anhieb$/);
  assert.notEqual(await page.text('.pkt'), '0 Punkte');
  const next = await listen(page);
  assert.notEqual(next, call);
  assert.equal(await number(page), 'Rufzeichen 2 von 20');
});

check('1.2 Nichts geschrieben und nichts gegeben: nach 2 Sekunden nochmals dasselbe', {}, async (page) => {
  await startBlock(page);
  const call = await listen(page);
  const ms = await page.until(phase.hoeren);
  assert.ok(Math.abs(ms - 2000) < 50, `nach ${ms} ms`);
  assert.equal(await listen(page), call);
  assert.equal(await repetitions(page), 'Wiederholungen 1 von 4');
});

check('1.3 Falsch geschrieben: Hinweis und nach 2 Sekunden nochmals', {}, async (page) => {
  await startBlock(page);
  const call = await listen(page);
  await page.type('XX1XX');
  const ms = await page.until(phase.hoeren);
  assert.ok(Math.abs(ms - 2000) < 50, `nach ${ms} ms`);
  assert.equal(await page.text('.hinweis'), 'XX1XX stimmt noch nicht. Hör nochmals hin.');
  assert.equal(await listen(page), call);
});

check('1.4 Falsch gegeben und weitergetastet: Das Rufzeichen wartet, bis Ruhe ist', {}, async (page) => {
  await startBlock(page);
  const call = await listen(page);
  await page.type(call);
  await page.press('Enter');
  await page.key('TEST');
  await page.until(phase.falsch);
  assert.match(await page.text('.hinweis'), /gegeben TEST\. Hör nochmals hin/);
  await page.mark();
  for (let i = 0; i < 5; i++) { await page.key('PARIS'); await page.advance(1500); }
  assert.ok(await page.run(phase.falsch), 'noch keine Wiederholung');
  assert.deepEqual(await page.heard(), []);
  await page.until(phase.hoeren, 2000);
  assert.equal(await listen(page), call);
});

check('1.6 und 1.7 Ganzer Block: 20 von 20 richtig, Auswertung, Punkte und Übungszeit in der Übersicht', { settings: { wpm: 15 } }, async (page) => {
  await startBlock(page);
  const calls = [];
  for (let i = 0; i < 20; i++) {
    assert.equal(await number(page), `Rufzeichen ${i + 1} von 20`);
    const call = await listen(page);
    calls.push(call);
    await answer(page, call);
    await page.until(phase.richtig);
    await page.until(() => document.querySelector('.ph')?.dataset.p !== 'richtig');
  }
  assert.equal(new Set(calls).size, 20);
  assert.equal(await page.text('h1'), 'Block beendet');
  assert.match(await page.text(), /20 von 20 Rufzeichen auf Anhieb richtig\. Das sind 100 %\./);
  const [block] = (await page.stored()).sessions;
  assert.deepEqual(block.results.map((r) => r.call), calls);
  assert.ok(block.complete && block.points > 2000);
  // Die Berggeissen feiern, die Szene geht von selbst zu Ende.
  assert.match(await page.text('#logo'), /Geschafft!\s+100 % auf Anhieb richtig/);
  await page.until(() => !document.querySelector('#logo'), 6000);

  await page.click('[data-tu=zumTraining]');
  assert.equal(await page.text('.titel'), 'Training');
  await page.click('.mainnav [data-zu=start]');
  const minutes = Math.round(block.duration / 60000);
  assert.ok(minutes >= 1);
  assert.match(await page.text(), new RegExp(`Diese Woche: ${minutes} von 90 Minuten`));
  assert.match(await page.text(), /Block 1\s+100 % auf Anhieb/);
  await page.click('[data-messwert=punkte]');
  assert.ok((await page.html('.verlaufsbild.vb')).includes(`${block.points} Punkte`));
});

// ---- Ton ----

check('2.2 (teilweise) Jeder Lautstärkeregler ändert nur seinen Ton', {}, async (page) => {
  const level = async () => {
    await page.mark();
    await page.click('[data-tu=probe]');
    await page.advance(20000);
    const [cq] = await page.heard();
    assert.equal(cq.text, 'CQ SOTA DE HB9ABC');
    return cq.levels[0];
  };
  await page.click('.rail .zahnrad');
  const normal = await level();
  await page.mark();
  await page.slide('[data-regler=sidetone]', 9);
  assert.deepEqual(values(await page.sent(), CC.SIDETONE), [9]);
  assert.equal(await level(), normal, 'Rufzeichen gleich laut');
  await page.mark();
  await page.slide('[data-regler=callVolume]', 9);
  assert.deepEqual(values(await page.sent(), CC.SIDETONE), [], 'Seitenton unverändert');
  assert.ok(await level() > normal * 1.5, 'Rufzeichen lauter');
});

check('Lautstärken koppeln: der kleinere Wert gilt für beide, danach gehen sie gemeinsam', { settings: { sidetone: 8, callVolume: 3 } }, async (page) => {
  const state = () => page.run(() => [...document.querySelectorAll('[data-regler=sidetone],[data-regler=callVolume]')].map((el) => [Number(el.value), Number(document.querySelector(`[data-anzeige=${el.dataset.regler}]`).textContent)]));
  const saved = () => page.run(() => { const s = JSON.parse(localStorage.getItem('cw-trainer')).settings; return [s.sidetone, s.callVolume, s.coupled]; });
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=ton]');
  await page.mark();
  await page.click('[data-tu=koppeln]');
  assert.deepEqual(await state(), [[3, 3], [3, 3]]);
  assert.deepEqual(values(await page.sent(), CC.SIDETONE), [3]);
  await page.slide('[data-regler=callVolume]', 7);
  assert.deepEqual(await saved(), [7, 7, true]);
  await page.slide('[data-regler=sidetone]', 0);
  assert.deepEqual(await state(), [[1, 1], [1, 1]], 'die Rufzeichen werden nie ganz stumm');
  // Im CW-Keyer ist nur ein Schieber zu sehen, der andere Wert geht mit. Die Kette zeigt es an.
  await page.click('.mainnav [data-zu=bereit]');
  await page.click('[data-zu=keyer]');
  await page.slide('[data-regler=sidetone]', 6);
  assert.deepEqual(await saved(), [6, 6, true]);
  const pressed = () => page.run(() => document.querySelector('[data-tu=koppeln]').getAttribute('aria-pressed'));
  assert.equal(await pressed(), 'true');
  await page.click('[data-tu=koppeln]');
  await page.slide('[data-regler=sidetone]', 8);
  assert.deepEqual(await saved(), [8, 6, false], 'getrennt gehen die Rufzeichen nicht mit');
  await page.click('[data-tu=koppeln]');
  assert.deepEqual(await state(), [[6, 6]]);
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=ton]');
  await page.click('[data-tu=koppeln]');
  assert.deepEqual(await saved(), [6, 6, false]);
  await page.slide('[data-regler=sidetone]', 0);
  await page.slide('[data-regler=callVolume]', 0);
  assert.deepEqual(await state(), [[0, 0], [1, 1]]);
});

check('Tonausgabe: Aus der früheren Auswahl «Rufzeichen am Rechner» wird «Interface»', { settings: { output: 'rechner' } }, async (page) => {
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=ton]');
  assert.deepEqual(await page.run(() => [...document.querySelectorAll('[data-setze=output]')].map((b) => [b.dataset.wert, b.getAttribute('aria-pressed') ?? b.getAttribute('aria-checked')])), [['interface', 'true'], ['komplett', 'false']]);
  assert.ok(await page.run(() => !!document.querySelector('[data-regler=callVolume]')));
});

check('Tonausgabe «Rechner»: Der Seitenton kommt aus dem Rechner, das Interface ist stumm', {}, async (page) => {
  const tones = () => page.run(() => window.pruef.tones.splice(0));
  await page.click('.rail .zahnrad');
  await page.key('A');
  assert.deepEqual(await tones(), [], 'ohne die Option kein Ton aus dem Rechner');
  await page.mark();
  await page.click('[data-setze=output][data-wert=komplett]');
  assert.deepEqual(values(await page.sent(), CC.SIDETONE), [0]);
  await page.mark();
  await page.slide('[data-regler=sidetone]', 8);
  assert.deepEqual(values(await page.sent(), CC.SIDETONE), [0], 'bleibt am Interface stumm');
  await page.key('A');
  const [dit, dah, ...more] = await tones();
  assert.deepEqual(more, []);
  assert.ok(Math.abs((dah.to - dah.from) / (dit.to - dit.from) - 3) < 0.05, 'Punkt und Strich im Verhältnis 1 zu 3');
  assert.ok(Math.abs(dit.level - 0.4) < 0.01, `Lautstärke ${dit.level}`);
  // Ausstecken mitten im Ton: Er darf nicht hängen bleiben.
  await page.run(() => window.pruef.note(62, true));
  await page.advance(100);
  await page.plug(false);
  assert.ok((await tones())[0].to);
  await page.plug(true);
  await page.click('[data-setze=output][data-wert=interface]');
  await page.key('A');
  assert.deepEqual(await tones(), []);
  assert.equal(values(await page.sent(), CC.SIDETONE).at(-1), 8);
});

check('Startlogo unter Linux: ein Bild je Höhenlinie, sparsam beim Speicher, danach übernimmt das SVG', {}, async (page) => {
  const [count, megabytes, hidden] = await page.run(async () => {
    const { logo } = await import('/js/logo.js');
    const { foldWithImages } = await import('/js/falten.js');
    document.body.insertAdjacentHTML('beforeend', `<div id="logo" style="width:2194px;height:1200px">${logo({ bild: '', zeilen: [] })}</div>`);
    foldWithImages(document.querySelector('#logo .lg'));
    const images = [...document.querySelectorAll('.falten canvas')];
    const result = [images.length, images.reduce((sum, i) => sum + i.width * i.height * 4 / 1e6, 0), document.querySelector('#logo .karte').style.visibility];
    images.forEach((i) => i.getAnimations().forEach((a) => a.finish()));
    return result;
  });
  assert.equal(count, 27);
  assert.ok(megabytes < 130, `${Math.round(megabytes)} MB`);
  assert.equal(hidden, 'hidden');
  await page.advance(1);
  assert.deepEqual(await page.run(() => [!!document.querySelector('.falten'), document.querySelector('#logo .karte').style.visibility]), [false, '']);
  await page.run(() => document.querySelector('#logo').remove());
});

for (const [qsb, name] of [['stark', 'schwankt'], ['ohne', 'bleibt gleich']]) {
  check(`2.4 (teilweise) QSB «${qsb}»: Die Lautstärke des Rufzeichens ${name}`, {}, async (page) => {
    await page.click('.rail .zahnrad');
    await page.click(`[data-setze=qsb][data-wert=${qsb}]`);
    await startBlock(page);
    const levels = [];
    for (let i = 0; i < 4; i++) {
      await page.until(phase.geben);
      levels.push(...(await page.heard())[0].levels);
      await page.mark();
      await page.press('ArrowRight'); // steht im Eingabefeld, dort überspringt der Pfeil nicht
      await page.until(phase.hoeren);
    }
    const [least, most] = [Math.min(...levels), Math.max(...levels)];
    if (qsb === 'ohne') assert.equal(least, most); else assert.ok(most > 2 * least, `${least} bis ${most}`);
  });
}

// ---- Unterbrechen und Verbindung ----

check('3.1 Pause und Weiter: dasselbe Rufzeichen, keine Wiederholung gezählt', {}, async (page) => {
  await startBlock(page);
  const call = await listen(page);
  await page.click('[data-tu=pause]');
  assert.ok(await page.run(phase.pause));
  await page.advance(20000);
  assert.deepEqual(await page.heard(), [], 'in der Pause bleibt es still');
  await page.click('[data-tu=pause]');
  assert.equal(await listen(page), call);
  assert.equal(await repetitions(page), 'Wiederholungen 0 von 4');
  assert.equal(await number(page), 'Rufzeichen 1 von 20');
});

check('3.2 Überspringen: Das Rufzeichen wird gezeigt und gibt 0 Punkte', {}, async (page) => {
  await startBlock(page);
  const call = await listen(page);
  await page.click('[data-tu=skip]');
  assert.ok(await page.run(phase.loesung));
  assert.equal((await page.text('.zeichen')).replace(/\s/g, ''), call);
  assert.equal(await page.text('.hinweis'), `Das war ${call}. 0 Punkte.`);
  assert.equal(await page.text('.pkt'), '0 Punkte');
  assert.notEqual(await listen(page), call);
});

check('3.3 (teilweise) Interface weg und wieder da: Der Block pausiert und geht mit «Weiter» weiter', {}, async (page) => {
  await startBlock(page);
  const call = await listen(page);
  await page.plug(false);
  assert.ok(await page.run(phase.pause));
  assert.match(await page.text('.hinweis'), /Interface ist nicht verbunden/);
  await page.click('[data-tu=pause]');
  assert.ok(await page.run(phase.pause), 'ohne Interface geht es nicht weiter');
  await page.plug(true);
  assert.ok(await page.run(phase.pause), 'nicht von selbst weiter');
  await page.mark();
  await page.click('[data-tu=pause]');
  assert.equal(await listen(page), call);
  await answer(page, call);
  await page.until(phase.richtig);
});

check('3.4 Esc beendet den Block vorzeitig', {}, async (page) => {
  await startBlock(page);
  await answer(page, await listen(page));
  await page.until(phase.richtig);
  await listen(page);
  await page.press('Escape');
  assert.equal(await page.text('.dlg h2'), 'Block beenden?');
  await page.press('Escape'); // schliesst nur die Rückfrage, das Rufzeichen kommt nochmals
  await listen(page);
  await page.press('Escape');
  await page.click('.dlg .btn:last-child');
  assert.equal(await page.text('h1'), 'Block vorzeitig beendet');
  await page.mark();
  await page.advance(10000);
  assert.deepEqual(await page.heard(), []);
});

// ---- Einstellungen und Lernplan ----

check('4.1 Punkt und Strich vertauscht: Das Interface bekommt es gemeldet, «Taste testen» zeigt es', {}, async (page) => {
  const lit = () => page.run(async () => {
    const release = await window.pruef.lever('tip', 50);
    const on = [...document.querySelectorAll('[data-lampe][data-an=ja]')].map((e) => e.innerText.trim());
    release();
    return on;
  });
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=taste]');
  assert.deepEqual(await lit(), ['Punkt']);
  await page.mark();
  await page.click('[data-setze=swap][data-wert=true]');
  assert.deepEqual(values(await page.sent(), CC.SWAP), [1]);
  assert.deepEqual(await lit(), ['Strich']);
  await page.click('[data-setze=swap][data-wert=false]');
  assert.deepEqual(await lit(), ['Punkt']);
});

check('4.3 Eigenes Logbuch laden: Anzahl erscheint, im Block kommen Rufzeichen daraus', {}, async (page) => {
  const own = ['HB9AAA', 'DL1BBB', 'OE7CCC/P', 'F5DDD', 'SP9EEE'];
  const folder = await mkdtemp(path.join(tmpdir(), 'dit2summit-adif-'));
  try {
    const file = path.join(folder, 'log.adi');
    await writeFile(file, `Test\n<EOH>\n${[...own, own[0]].map((c) => `<CALL:${c.length}>${c} <MODE:2>CW <EOR>`).join('\n')}`);
    await page.click('.rail .zahnrad');
    await page.click('.gruppen [data-gruppe=training]');
    await page.click('[data-setze=source][data-wert=logbuch]');
    const { root } = await page.send('DOM.getDocument');
    const { nodeId } = await page.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' });
    await page.send('DOM.setFileInputFiles', { nodeId, files: [file] });
    for (let i = 0; i < 100 && !(await page.stored()).logbook?.length; i++) await new Promise((r) => setTimeout(r, 20));
    assert.match(await page.text(), /5 Rufzeichen geladen/);
  } finally { await rm(folder, { recursive: true }); }
  await startBlock(page);
  const heard = [];
  for (let i = 0; i < 5; i++) {
    heard.push(await listen(page));
    await page.click('[data-tu=skip]');
  }
  assert.deepEqual(heard.sort(), own.sort());
});

/** Fertige Blöcke für Tests, die einen Verlauf brauchen */
const blocks = (rates, wpm = 15) => rates.map((rate, i) => ({
  date: new Date(Date.now() - (rates.length - i) * 60000).toISOString(), wpm, qsb: 'ohne', qrm: 'ohne', qrn: 'ohne', points: 1500 + i, rate, duration: 240000, complete: true, results: [],
}));

check('4.4 Neues Ziel beim Hören: Die Übersicht zeigt es, Punkte und Verlauf bleiben', { sessions: blocks([0.8, 0.95]) }, async (page) => {
  const target = () => page.run(() => document.querySelector('.kartenbild svg').getAttribute('aria-label'));
  assert.match(await target(), /Aktivierungszone bei 18 WPM/);
  const curve = await page.html('.verlaufsbild.vb');
  const { sessions } = await page.stored();
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=profil]');
  await page.slide('[data-plan=to]', 20);
  await page.click('.mainnav [data-zu=start]');
  assert.match(await target(), /Aktivierungszone bei 20 WPM/);
  assert.equal(await page.html('.verlaufsbild.vb'), curve);
  assert.deepEqual((await page.stored()).sessions, sessions);
});

test('Einzelheiten bleiben für die letzten 200 Blöcke, alles andere für immer', { skip, timeout: 120000 }, async () => {
  const detail = { results: [{ call: 'HB9ABC', state: 'gut', points: 10, repetitions: 0, tries: [] }], open: { call: 'DL1XYZ', tries: [] } };
  const old = blocks(Array(203).fill(0.95)).map((b) => ({ ...b, ...detail }));
  const flight = { type: 'activator', date: old[0].date, wpm: 15, points: 50, duration: 60000, complete: true, success: true, program: 'SOTA', ref: 'HB/BE-105', right: 4, logged: 4 };
  const sessions = [flight, ...old];
  const page = await browser.open({ sessions });
  try {
    await page.click('.rail .zahnrad');
    await page.slide('[data-regler=hz]', 710);
    const after = (await page.stored()).sessions;
    const plain = ({ results, open, ...rest }) => rest;
    assert.deepEqual(after.map(plain), sessions.map(plain));
    assert.deepEqual(after.slice(4), sessions.slice(4));
    assert.ok(after.slice(1, 4).every((b) => !('results' in b) && !('open' in b)));
    assert.deepEqual(await page.errors(), []);
  } finally { await page.close(); }
});

test('Voller Speicher: Meldung erscheint, die App läuft weiter, nach dem nächsten Speichern ist sie weg', { skip, timeout: 120000 }, async () => {
  const page = await browser.open({});
  const notice = () => page.run(() => document.querySelector('#meldung').textContent);
  try {
    await page.run(() => { window.setItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('voll', 'QuotaExceededError'); }; });
    await startBlock(page);
    await answer(page, await listen(page));
    await page.until(phase.richtig);
    await page.press('Escape');
    await page.click('.dlg .btn:last-child');
    assert.match(await notice(), /kann im Moment nicht speichern/);
    assert.match(await page.text(), /Block vorzeitig beendet/);
    await page.click('#meldung .btn');
    assert.equal(await notice(), '');
    await page.press('Escape');
    await page.click('.rail .zahnrad');
    await page.slide('[data-regler=hz]', 710);
    assert.match(await notice(), /nicht speichern/);
    await page.run(() => { Storage.prototype.setItem = window.setItem; });
    await page.slide('[data-regler=hz]', 720);
    assert.equal(await notice(), '');
    const { sessions, settings } = await page.stored();
    assert.equal(sessions.length, 1);
    assert.equal(settings.hz, 720);
    assert.deepEqual(await page.errors(), []);
  } finally { await page.close(); }
});

check('«Auf dem Band» und «Ablauf» vor dem Block: gilt ab dem ersten Rufzeichen und auch in den Einstellungen', {}, async (page) => {
  const uneven = async () => { // Punkte und Striche eines Rufzeichens sind verschieden lang
    await page.until(phase.geben);
    const { lengths } = (await page.heard()).find((p) => p.voice === 0);
    const dits = lengths.filter((l) => l < 100);
    return Math.max(...dits) - Math.min(...dits) > 2;
  };
  await page.click('.mainnav [data-zu=bereit]');
  await page.click('[data-zu=block]');
  const shown = () => page.run(() => [...document.querySelectorAll('.vorbereitung [aria-pressed=true]')].map((b) => b.textContent));
  assert.deepEqual(await shown(), ['ohne', 'ohne', 'ohne', 'Paddle', 'mit Eingabefeld']);
  await page.click('.vorbereitung [data-setze=qsb][data-wert=stark]');
  await page.click('.vorbereitung [data-setze=qrm][data-wert=mittel]');
  await page.click('.vorbereitung [data-setze=callKey][data-wert=straight]');
  assert.deepEqual(await shown(), ['stark', 'mittel', 'ohne', 'Straight Key', 'mit Eingabefeld']);
  await page.slide('.vorbereitung [data-regler=repetitions]', 2);
  await page.slide('.vorbereitung [data-regler=wait]', 5);
  await page.run(() => document.querySelector('.vorbereitung [data-regler=wait]').focus()); // Enter startet auch vom Regler aus
  await page.mark();
  await page.press('Enter');
  assert.equal(await uneven(), true);
  assert.ok((await page.heard()).some((p) => p.voice === 1), 'QRM ist zu hören');
  assert.match(await page.text('.kopf .mut'), /QSB stark, QRM mittel/);
  assert.equal(await repetitions(page), 'Wiederholungen 0 von 2');
  await page.press('Escape');
  assert.match(await page.text('h1'), /vorbereiten/);
  await page.click('.vorbereitung [data-zu=einstellungen]');
  assert.equal(await page.text('[data-setze=qsb][aria-pressed=true]'), 'stark');
  await page.click('.zurueck');
  assert.equal(await page.text('[data-anzeige=wait]'), '5 Sekunden');
  await page.click('.vorbereitung [data-setze=notes][data-wert=ohne]');
  await page.click('.vorbereitung [data-setze=callKey][data-wert=paddle]');
  await page.mark();
  await page.click('[data-tu=los]');
  assert.equal(await uneven(), false);
  assert.equal(await page.run(() => document.querySelectorAll('.mitschrift').length), 0, 'ohne Eingabefeld');
});

test('4.5 Beenden und neu starten: Einstellungen, Punkte und Verlauf sind noch da', { skip, timeout: 120000 }, async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'dit2summit-neustart-'));
  let own = await Browser.launch({ folder });
  try {
    const { port } = own;
    let page = await own.open({ shared: true, sessions: blocks([0.8, 0.95]) });
    await page.click('.rail .zahnrad');
    await page.slide('[data-regler=hz]', 710);
    await page.click('[data-setze=qrm][data-wert=mittel]');
    await startBlock(page);
    await answer(page, await listen(page));
    await page.until(phase.richtig);
    await page.press('Escape');
    await page.click('.dlg .btn:last-child');
    const before = await page.stored();
    assert.equal(before.sessions.length, 3);
    assert.ok(before.sessions[2].points > 0);
    await own.close();

    own = await Browser.launch({ folder, port });
    page = await own.open({ shared: true, profile: null });
    assert.deepEqual(await page.stored(), { ...before, starts: before.starts + 1 });
    assert.match(await page.text(), /Block 1\s+95 % auf Anhieb/);
    await page.click('.rail .zahnrad');
    assert.equal(await page.text('[data-anzeige=hz]'), '710 Hz');
    assert.equal(await page.text('[data-setze=qrm][aria-pressed=true]'), 'mittel');
    assert.deepEqual(await page.errors(), []);
  } finally {
    await own.close();
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

// ---- CW-Keyer, Prellen, Gebertiming ----

async function openKeyer(page) {
  await page.click('.mainnav [data-zu=bereit]');
  await page.click('.karten [data-zu=keyer]');
}
const written = async (page) => (await page.text('[data-freitext]')).trim();

check('5.1 CW-Keyer: Text und Wortabstände stimmen', {}, async (page) => {
  await openKeyer(page);
  await page.key('CQ CQ DE HB9ABC');
  await page.advance(1000);
  assert.equal(await written(page), 'CQ CQ DE HB9ABC');
});

check('5.2 Tempo ändern und mit «Zurück» in den CW-Keyer: neues Tempo, Text noch da', {}, async (page) => {
  await openKeyer(page);
  await page.key('CQ TEST');
  await page.advance(1000);
  await page.click('main [data-zu=einstellungen]');
  await page.mark();
  await page.slide('[data-regler=keyWpm]', 12);
  assert.equal(values(await page.sent(), CC.WPM).at(-1), 12);
  await page.click('[data-tu=back]');
  assert.equal(await page.text('h1'), 'CW-Keyer');
  assert.match(await page.text('[data-bedingungen]'), /^12 WPM/);
  assert.equal(await written(page), 'CQ TEST');
  await page.key('DE HB9ABC');
  await page.advance(1500);
  assert.equal(await written(page), 'CQ TEST DE HB9ABC');
});

const bounces = (page, list) => page.run((all) => { for (const [cc, ms] of all) window.cw.prellen(cc, ms); }, list);

check('Tasten-Check: Intro und Hilfe führen direkt dorthin', {}, async (page) => {
  const visible = () => page.run(() => { const r = document.querySelector('[data-prellen]')?.getBoundingClientRect(); return !!r && r.top >= 0 && r.top < innerHeight; });
  await page.click('.mainnav [data-zu=intro]');
  await page.click('[data-station="2"]');
  await page.click('[data-szene="2"] [data-ziel=prellen]');
  assert.ok(await visible());
  await page.click('.mainnav [data-zu=hilfe]');
  await page.click('[data-thema=check]');
  await page.click('.sign[data-ziel=prellen]');
  assert.ok(await visible());
  assert.match(await page.text('[data-prellen]'), /^Tasten-Check/);
});

check('5.3 und 5.4 (teilweise) Tasten-Check: Balken, Werte, Zurücksetzen und neue Aufzeichnung', {}, async (page) => {
  const [TIP, RING] = [117, 118];
  await bounces(page, [[TIP, 0], [TIP, 2], [TIP, 4], [RING, 1]]);
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=taste]');
  const figures = () => page.run(() => [...document.querySelectorAll('.prellbild')].map((f) => ({
    name: f.querySelector('b').innerText, values: [...f.querySelectorAll('dd')].map((d) => d.innerText), bars: f.querySelectorAll('rect.balken').length,
  })));
  assert.deepEqual(await figures(), [
    { name: 'Punkt', values: ['2 ms', '3 ms', '4 ms'], bars: 2 },
    { name: 'Strich', values: ['1 ms', '1 ms', '1 ms'], bars: 1 },
  ]);
  await page.click('[data-tu=prellenNeu]');
  assert.deepEqual(await figures(), []);
  assert.match(await page.text('[data-prellen]'), /Noch nichts aufgezeichnet/);
  await bounces(page, [[TIP, 5]]);
  assert.deepEqual((await figures())[0], { name: 'Punkt', values: ['5 ms', '5 ms', '5 ms'], bars: 1 });
});

check('5.5 (teilweise) Taste während des Rufzeichens: Seitenton stumm, das Rufzeichen läuft weiter', { settings: { sidetone: 6 } }, async (page) => {
  await startBlock(page);
  await page.advance(600);
  assert.ok(await page.run(phase.hoeren));
  assert.deepEqual(values(await page.sent(), CC.SIDETONE), [0], 'stumm ab Beginn des Rufzeichens');
  await page.key('EE');
  assert.ok(await page.run(phase.hoeren));
  await page.until(phase.geben);
  const [call] = await page.heard();
  assert.deepEqual(values(await page.sent(), CC.SIDETONE), [0, 6], 'danach wieder da');
  assert.equal((await page.text('.zeichen')).trim(), '', 'zu früh Getastetes zählt nicht');
  await answer(page, call.text);
  await page.until(phase.richtig);
});

check('5.6 Viel zu weiter Abstand: «Gebertiming falsch», das Rufzeichen kommt nochmals', {}, async (page) => {
  await startBlock(page);
  const call = await listen(page);
  await answer(page, call, { gaps: { 2: 6.5 } });
  await page.until(phase.falsch);
  assert.equal(await page.text('.fehlertext'), 'Gebertiming falsch');
  assert.equal(await page.text('.hinweis'), 'Das Rufzeichen stimmt. Hör nochmals hin.');
  assert.equal(await listen(page), call);
});

// ---- Tempo Geben und Activator ----

check('6.1 (teilweise) Schieber «Tempo Geben» im CW-Keyer: Das Interface bekommt jedes neue Tempo', {}, async (page) => {
  await openKeyer(page);
  await page.key('CQ');
  await page.advance(1000);
  await page.mark();
  for (const wpm of [18, 14, 10]) await page.slide('[data-regler=keyWpm]', wpm);
  assert.deepEqual(values(await page.sent(), CC.WPM), [18, 14, 10]);
  await page.key('DE K');
  await page.advance(2000);
  assert.equal(await written(page), 'CQ DE K');
});

check('6.2 Hören mit 18, Geben mit 12 WPM: beides gilt, richtig Gegebenes ist richtig', { settings: { wpm: 18, keyWpm: 12 } }, async (page) => {
  await startBlock(page);
  for (let i = 0; i < 3; i++) {
    await page.until(phase.geben);
    const [call] = await page.heard();
    await page.mark();
    assert.equal(call.wpm, 18);
    assert.equal(await page.run(() => window.pruef.sent.findLast((m) => m.data[1] === 20).data[2]), 12);
    await answer(page, call.text);
    await page.until(phase.richtig);
  }
});

check('6.3 Zwei Zeichen ohne Abstand: falsch, ein unbekanntes Zeichen steht als * mit Erklärung', {}, async (page) => {
  await startBlock(page);
  const call = await listen(page);
  await page.type(call);
  await page.press('Enter');
  await page.key('HB9ABC', { gaps: { 1: 1 } }); // H und B zusammen gibt es nicht
  await page.until(phase.falsch);
  assert.equal(await page.text('.fehlertext'), 'Gebertiming falsch');
  assert.match(await page.text('.hinweis'), /\*9ABC.*Beim \* sind zwei Zeichen zusammengelaufen/);
  assert.equal(await listen(page), call);
});

const OWN = 'HB9ABC/P';
const REF = 'HB/BE-105';
const operating = { ref: REF, portable: true, chaserKey: 'paddle' };
const chaserDone = () => document.querySelector('.ph')?.title === 'Jetzt geben';
const chaserSends = () => document.querySelector('.ph')?.title === 'Zuhören';

/** Vom Menü über Referenz und Spot bis zum Funken */
async function activate(page) {
  await page.click('.mainnav [data-zu=bereit]');
  await page.click('.karten [data-zu=activator]');
  await page.click('[data-spotten]');
  await page.click('[data-tu=cqRufen]');
}

/** Gibt etwas und hört, was danach kommt */
async function say(page, text) {
  await page.mark();
  await page.key(text);
  await page.until(chaserSends, 20000);
  await page.until(chaserDone, 60000); // mit Referenz dauert eine Antwort über eine halbe Minute
  return page.heard();
}
const hear = async (page, text) => (await say(page, text)).map((p) => p.text).join(' ');
const CQ = `CQ SOTA DE ${OWN} K`;

async function logQso(page, { call, given, received, ref }) {
  for (const [name, value] of Object.entries({ call, given, received, ref })) if (value) await page.type(value, `.log [name=${name}]`);
  await page.press('Enter');
}

check('6.4 Mit Namen gegrüsst: Der Chaser grüsst mit deinem Namen zurück und gibt den Rapport', { activator: { ...operating, names: true } }, async (page) => {
  await activate(page);
  const call = await hear(page, CQ);
  await page.type(call, '.log [name=call]');
  const [, greeting] = (await page.text('[data-logtext]')).match(/^Das ist \S+\. Grüsse zum Beispiel mit (G[AEM] [A-Z]+)\.$/) ?? [];
  assert.ok(greeting, 'Vorname steht im Log');
  const [, received] = (await hear(page, `${call} ${greeting} UR 559 559 BK`)).match(/^R G[AEM] RENE UR (\d[\dN]{2}) \1 BK$/);
  await hear(page, 'TU 73');
  await logQso(page, { call, given: '559', received });
  await page.key('QRT');
  await page.until(() => !!document.querySelector('.urteil'));
  assert.equal(await page.text('.urteil'), 'Richtig, +10 für den Namen');
});

check('6.5 bis 6.7 S2S: Referenz erkannt, REF? beantwortet, Log und Übersicht stimmen', { activator: { ...operating, s2s: true } }, async (page) => {
  await activate(page);
  let portable = null;
  let others = 0;
  for (let i = 0; !portable; i++) {
    assert.ok(i < 10, 'rund jeder fünfte Chaser meldet sich mit S2S');
    const call = await hear(page, CQ);
    if (call.endsWith(' S2S')) { portable = call.replace(' S2S', ''); break; }
    others++;
    const [, received] = (await hear(page, `${call} UR 559 559 BK`)).match(/(\d[\dN]{2})/);
    assert.match(await hear(page, 'TU 73'), /EE$/);
    await logQso(page, { call, given: '559', received });
  }
  // 6.5
  const reply = await hear(page, `${portable} UR 559 559 REF HB/BE 105 HB/BE 105 BK`);
  const [, report, ref] = reply.match(/^BK R TU (\d[\dN]{2}) \1 REF (\S+ \d{3}) \2 BK$/) ?? assert.fail(reply);
  // 6.6
  assert.equal(await hear(page, 'REF?'), `REF ${ref} ${ref} BK`);
  assert.match(await hear(page, 'R TU 73'), /EE$/);
  // 6.7
  await logQso(page, { call: portable, given: '559', received: report, ref });
  await page.key('QRT');
  await page.until(() => document.querySelector('h1').innerText === 'Aktivierung beendet');
  assert.equal(await page.run(() => document.querySelectorAll('.urteil[data-ok=nein]').length), 0);
  assert.match(await page.text(), /Richtig, 1 Rückfrage/);
  assert.match(await page.text('#logo'), /Geschafft!\s+\S+ ist aktiviert/);
  await page.press('Escape'); // überspringt nur die Szene
  assert.equal(await page.run(() => !!document.querySelector('#logo')), false);
  assert.equal(await page.text('h1'), 'Aktivierung beendet');
  await page.click('[data-tu=zumTraining]');
  assert.equal(await page.text('.titel'), 'Training');
  await page.click('.mainnav [data-zu=start]');
  const line = (await page.text('.aktivierungen')).replace(/\s+/g, ' ');
  assert.match(line, new RegExp(`${REF} .*${others + 1} von ${others + 1} QSOs? richtig.* 1 S2S`));
});

check('6.8 Pile-up «4 Chaser»: Auf einen Teil mit Fragezeichen rufen nur die passenden', { activator: { ...operating, pileup: '4' } }, async (page) => {
  await activate(page);
  const all = (await say(page, CQ)).map((p) => p.text);
  assert.equal(new Set(all).size, 4);
  const part = all[0].slice(0, 3);
  const matching = all.filter((c) => c.includes(part));
  assert.ok(matching.length < 4);
  assert.deepEqual((await say(page, `${part}?`)).map((p) => p.text).sort(), matching.sort());
});

check('6.9 (teilweise) Pile-up «Chaos» mit Bandrauschen: Beim Geben verstummt es, der Seitenton ist nie stumm', { settings: { qrn: 'ohne' }, activator: { ...operating, pileup: 'chaos', qrn: 'leicht' } }, async (page) => {
  await activate(page);
  await page.mark();
  await page.key(CQ);
  await page.until(chaserSends);
  await page.advance(1500);
  const before = await page.sent();
  assert.ok(before.some(([s, n]) => s === NOTE_ON && n >= 64), 'es rufen Chaser');
  await page.run(() => { window.pruef.note(60, true); });
  await page.advance(60);
  await page.run(() => { window.pruef.note(60, false); });
  assert.ok(await page.run(chaserDone));
  await page.advance(100); // so weit im Voraus gehen Meldungen ans Interface
  await page.mark();
  await page.advance(1200);
  const later = await page.sent();
  assert.deepEqual(later.filter(([s, n]) => s === NOTE_ON && n >= 64), [], 'keine Töne mehr');
  assert.ok(values(later, CC.NOISE).every((v) => v > 0) && values(later, CC.NOISE).length, 'das Bandrauschen läuft weiter');
  assert.ok(!values([...before, ...later], CC.SIDETONE).includes(0), 'Seitenton nie stumm geschaltet');
});

check('6.10 (teilweise) Tastensymbol: grün verbunden, grau und durchgestrichen getrennt', {}, async (page) => {
  const symbol = () => page.run(() => {
    const el = [...document.querySelectorAll('.verb')].find((e) => e.offsetParent !== null || e.getClientRects().length);
    return { title: el.title, colour: getComputedStyle(el).color, look: el.dataset.s };
  });
  const green = await symbol();
  assert.equal(green.title, 'Interface verbunden');
  await page.plug(false);
  const grey = await symbol();
  assert.equal(grey.title, 'Interface nicht verbunden');
  assert.notEqual(grey.colour, green.colour);
  await page.plug(true);
  assert.deepEqual(await symbol(), green);
  await page.click('.rail button.verb');
  assert.equal(await page.run(() => document.querySelector('.gruppen [aria-pressed=true]').textContent), 'Morsetaste');
});

check('Einstellungen «Ton und Tempo»: Störungen stehen hier, «Probe hören» ist der Hauptknopf und ruft CQ SOTA mit dem eigenen Rufzeichen', {}, async (page) => {
  await page.click('.mainnav [data-zu=bereit]');
  await page.click('.karte [data-zu=einstellungen][data-gruppe=ton]');
  assert.equal(await page.text('.gruppen [aria-pressed=true]'), 'Ton und Tempo');
  for (const key of ['qsb', 'qrm', 'qrn']) assert.ok(await page.text(`[data-setze=${key}]`), key);
  await page.mark();
  await page.click('.sign[data-tu=probe]');
  await page.advance(20000);
  assert.equal((await page.heard())[0].text, 'CQ SOTA DE HB9ABC');
  await page.click('.sign[data-tu=probe]');
  await page.advance(1000);
  await page.press('Escape');
  await page.advance(500);
  await page.mark();
  await page.advance(5000);
  assert.deepEqual(await page.heard(), [], 'Esc bricht die Probe ab');
  assert.equal(await page.text('.gruppen [aria-pressed=true]'), 'Ton und Tempo', 'und bleibt in den Einstellungen');
  await page.click('.sign[data-tu=probe]');
  await page.advance(20000);
  await page.press('Escape');
  assert.equal(await page.text('.titel'), 'Training', 'ohne Probe schliesst Esc die Einstellungen');
  await page.click('.rail .zahnrad');
  await page.click('.sign[data-tu=probe]');
  await page.advance(1000);
  await page.click('.gruppen [data-gruppe=training]');
  assert.equal(await page.text('[data-setze=qsb]'), null);
  await page.advance(500);
  await page.mark();
  await page.advance(5000);
  assert.deepEqual(await page.heard(), [], 'beim Wechsel verstummt die Probe');
});

check('Einstellungen schliessen: zweiter Klick auf dasselbe Symbol oder Esc führt zurück, das andere Symbol wechselt', {}, async (page) => {
  const title = () => page.text('.titel');
  const chosen = () => page.text('.gruppen [aria-pressed=true]');
  await page.click('.mainnav [data-zu=bereit]');
  const before = await title();
  await page.click('.rail .zahnrad');
  assert.equal(await chosen(), 'Ton und Tempo');
  await page.click('.rail button.verb');
  assert.equal(await chosen(), 'Morsetaste');
  await page.click('.rail .zahnrad');
  assert.equal(await chosen(), 'Ton und Tempo');
  await page.click('.rail .zahnrad');
  assert.equal(await title(), before);
  await page.click('.rail button.verb');
  await page.click('.rail button.verb');
  assert.equal(await title(), before);
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=taste]');
  await page.click('.rail .zahnrad'); // die Gruppe von Hand gewählt: das Zahnrad schliesst trotzdem
  assert.equal(await title(), before);

  await page.click('.rail .zahnrad');
  await page.click('[data-info]');
  await page.press('Escape');
  assert.equal(await page.run(() => document.querySelectorAll('[data-info][aria-expanded=true]').length), 0);
  assert.equal(await title(), 'Einstellungen');
  await page.press('Escape');
  assert.equal(await title(), before);
});

check('Ohne Interface: Bild des Pro Micro und Hinweis auf die Interface-Software, der Link führt zur Anleitung', {}, async (page) => {
  const shown = () => page.run(() => document.querySelectorAll('.anschluss svg').length);
  await page.click('.mainnav [data-zu=bereit]');
  assert.equal(await shown(), 0);
  await page.plug(false);
  assert.equal(await shown(), 2);
  assert.match(await page.text('.anschluss'), /USB-Datenkabel[^]*Interface-Software/);
  await page.click('.anschluss [data-zu=hilfe]');
  assert.match(await page.text('[data-laden]'), /Pro Micro laden/);
  assert.match(await page.text('.zurueck'), /Zurück: Training/);
  await page.click('.zurueck');
  await page.plug(true);
  assert.equal(await shown(), 0);
});

check('Interface-Software: Der Knopf öffnet den Ordner und zeigt, wo er liegt', {}, async (page) => {
  await page.click('.mainnav [data-zu=hilfe]');
  await page.click('[data-thema=taste]');
  await page.click('[data-tu=interfaceOrdner]');
  const line = '.knoepfe:has([data-tu=interfaceOrdner]) + [data-ordner]';
  assert.match(await page.text(line), /nur in der installierten App/);
  await page.run(() => { window.huelle = { interfaceOrdner: async () => '/home/rene/Dit2Summit-Interface-1.0.0' }; });
  await page.click('[data-tu=interfaceOrdner]');
  assert.match(await page.text(line), /liegt hier: \/home\/rene\/Dit2Summit-Interface-1/);
});

check('Interface-Software direkt laden: suchen, bestätigen, laden und mit RST retten', {}, async (page) => {
  await page.run(async () => {
    const { FakeBoard, FakeSerial } = await import('/test/bedienung/promicro.js');
    const { findBoards, load, parseHex } = await import('/js/flashen.js');
    const image = parseHex(await (await fetch('/firmware/interface-5V-16MHz.hex')).text());
    const onStart = () => { if (window.board) window.cw.stecker(true); };
    window.board = new FakeBoard({ onStart });
    window.other = new FakeBoard({ ids: [0x1b4f, 0x9204, 0x9203] });
    board.plugged = other.plugged = false;
    const serial = new FakeSerial(board, other);
    let stopped = false;
    window.huelle = { flasher: {
      boards: () => findBoards(serial),
      load: (byHand, onNews) => { stopped = false; return load(serial, image, { byHand, onState: onNews, progress: (v) => onNews('laden', v), stop: () => stopped }); },
      stop: () => { stopped = true; },
    } };
  });
  await page.plug(false);
  const button = (key) => page.run((k) => { const b = document.querySelector(`[data-flash=${k}]`); return b ? !b.disabled : null; }, key);
  await page.click('.mainnav [data-zu=hilfe]');
  await page.click('[data-thema=taste]');
  await page.click('[data-tu=flashen]');
  await page.advance(600);
  assert.match(await page.text('.fund'), /Noch kein Board/);
  assert.equal(await button('laden'), null);
  await page.run(() => { other.plugged = true; });
  await page.advance(600);
  assert.match(await page.text('.fund'), /3\.3 V/);
  await page.click('[data-modell]');
  assert.equal(await button('laden'), false, 'nie auf das falsche Modell');
  await page.run(() => { board.plugged = true; });
  await page.advance(600);
  assert.match(await page.text('.fund'), /Mehrere Boards/);
  assert.equal(await button('laden'), false);
  await page.run(() => { other.plugged = false; });
  await page.advance(600);
  assert.match(await page.text('.fund'), /Arduino Leonardo \(USB 2341:8036\)/);
  assert.equal(await button('laden'), true);
  await page.click('[data-modell]');
  assert.equal(await button('laden'), false, 'erst mit dem Haken beim Modell');
  await page.click('[data-modell]');
  await page.click('[data-flash=laden]');
  for (let i = 0; i < 60 && !/Fertig/.test(await page.text('#frage')); i++) await page.advance(300);
  assert.match(await page.text('#frage'), /geladen und geprüft, das Interface ist verbunden/);
  assert.equal(await page.run(() => board.mode), 'programm');
  await page.click('[data-flash=zu]');
  assert.equal(await page.text('#frage'), '');

  // Board meldet sich nicht: Der Bootloader erscheint erst nach zweimal RST
  await page.run(() => { board.plugged = false; window.cw.stecker(false); });
  await page.click('[data-tu=flashen]');
  await page.advance(600);
  assert.equal(await button('reset'), false);
  await page.click('[data-modell]');
  await page.click('[data-flash=reset]');
  await page.advance(1000);
  assert.match(await page.text('#frage'), /RST zweimal/);
  await page.run(() => { board.plugged = true; board.reset(); });
  for (let i = 0; i < 60 && !/Fertig/.test(await page.text('#frage')); i++) await page.advance(300);
  assert.match(await page.text('#frage'), /geladen und geprüft/);
  await page.click('[data-flash=zu]');

  // Unter Linux fehlt das Recht: Befehl und Neustart nennen, kein Rat, der hier nicht hilft
  await page.run(() => { board.fault = 'recht'; });
  await page.click('[data-tu=flashen]');
  await page.advance(600);
  await page.click('[data-modell]');
  await page.click('[data-flash=laden]');
  for (let i = 0; i < 20 && !/nicht geklappt/.test(await page.text('#frage')); i++) await page.advance(300);
  assert.match(await page.text('#frage'), /usermod -aG dialout[^]*uucp[^]*Starte danach den Rechner neu/);
  assert.doesNotMatch(await page.text('#frage'), /meldet sich nicht/);
  await page.press('Escape');

  // Derselbe Knopf im Reiter «Version», auch ohne Interface. Danach steht der Fokus wieder dort.
  await page.run(() => { board.fault = null; window.cw.stecker(false); });
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=version]');
  await page.click('.oben [data-tu=flashen]', 'Pro Micro FW laden');
  await page.advance(600);
  await page.click('[data-modell]');
  await page.click('[data-flash=laden]');
  for (let i = 0; i < 60 && !/Fertig/.test(await page.text('#frage')); i++) await page.advance(300);
  assert.match(await page.text('#frage'), /geladen und geprüft/);
  await page.click('[data-flash=zu]');
  assert.equal(await page.run(() => document.activeElement.dataset.tu), 'flashen');

  // Ohne direktes Laden (Windows) führt der Knopf zur Anleitung
  await page.run(() => { delete window.huelle.flasher; window.cw.stecker(false); });
  await page.click('.oben .knoepfe button');
  assert.equal(await page.run(() => !!document.querySelector('[data-laden]')), true);
});

check('Info-Knopf: einer pro Seite, er erklärt jede Einstellung auf der Seite', {}, async (page) => {
  const good = async (where, least) => {
    assert.equal(await page.run(() => document.querySelectorAll('[data-info]').length), 1, where);
    assert.equal(await page.run(() => document.querySelector('#info').hidden), true, `${where}: zu Beginn zugeklappt`);
    await page.click('[data-info]');
    const { hidden, missing, count, text } = await page.run(() => {
      const names = [...document.querySelectorAll('.opt[aria-label]:not(:has([data-messwert])), .haupt input:not([type=file]), .haupt select')].map((el) => el.getAttribute('aria-label') ?? el.labels[0].textContent);
      const panel = document.querySelector('#info');
      const known = [...panel.querySelectorAll('dt')].map((el) => el.textContent);
      return { hidden: panel.hidden, missing: names.filter((n) => !known.includes(n)), count: known.length, text: panel.textContent };
    });
    assert.deepEqual({ hidden, missing }, { hidden: false, missing: [] }, where);
    assert.ok(count >= least, `${where}: ${count}`);
    assert.doesNotMatch(text, /undefined/);
  };
  await page.click('.rail .zahnrad');
  for (const [group, least] of [['taste', 5], ['ton', 11], ['training', 5], ['profil', 8], ['darstellung', 3], ['version', 1]]) {
    await page.click(`.gruppen [data-gruppe=${group}]`);
    await good(group, least);
  }
  for (const [module, least] of [['block', 7], ['keyer', 2], ['activator', 10]]) {
    await page.click('.mainnav [data-zu=bereit]');
    await page.click(`.karten [data-zu=${module}]`);
    await good(module, least);
  }
  await page.press('Escape');
  assert.equal(await page.run(() => document.querySelector('#info').hidden), true, 'Esc klappt sie zuerst zu');
});

check('Einstellungen mit Esc schliessen speichert ein Feld, in dem noch geschrieben wird', {}, async (page) => {
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=profil]');
  await page.run(() => { const f = document.querySelector('[data-plan=name]'); f.focus(); f.select(); });
  await page.type('Kim');
  await page.press('Escape');
  assert.equal(await page.run(() => JSON.parse(localStorage['cw-trainer']).profile.name), 'Kim');
  assert.match(await page.text('.titel'), /Kim/);
});

check('Esc macht dasselbe wie der Knopf oben links', {}, async (page) => {
  const title = () => page.text('h1');
  // Ohne beantwortetes Rufzeichen endet der Block ohne Rückfrage
  await page.click('.haupt [data-zu=bereit]');
  await page.click('[data-zu=block]');
  await page.press('Escape');
  assert.equal(await title(), 'Training');

  // Seiten mit «Zurück»
  await page.click('.mainnav [data-zu=bereit]');
  await page.click('[data-zu=keyer]');
  await page.press('Escape');
  assert.equal(await title(), 'Training');

  // Auswertung
  await page.click('[data-zu=block]');
  await page.click('[data-tu=los]');
  await answer(page, await listen(page));
  await page.until(phase.richtig);
  await page.click('[data-tu=beenden]');
  await page.click('.dlg .btn:last-child');
  assert.equal(await title(), 'Block vorzeitig beendet');
  await page.press('Escape');
  assert.equal(await title(), 'Training');
  assert.equal(await page.text('.zurueck'), '← Zurück: Übersicht');
});

check('Activator: Esc geht vom Spot zurück, im Betrieb fragt es nach, ohne QSO ohne Auswertung', { activator: operating }, async (page) => {
  const title = () => page.text('h1');
  await page.click('.mainnav [data-zu=bereit]');
  await page.click('[data-zu=activator]');
  const preparation = await title();
  await page.click('[data-spotten]');
  await page.press('Escape');
  assert.equal(await title(), preparation);
  await page.click('[data-spotten]');
  await page.click('[data-tu=cqRufen]');
  await page.press('Escape');
  assert.match(await page.text('.dlg'), /keine Auswertung/);
  await page.press('Escape');
  assert.equal(await page.run(() => !!document.querySelector('.zone2') && !document.querySelector('.dlg')), true);
  await page.press('Escape');
  await page.click('.dlg .btn:last-child');
  assert.equal(await title(), preparation);
});

check('Übersicht: «Zu den Trainings» führt zu den drei Karten, ohne einen Block zu starten', {}, async (page) => {
  await page.click('.mainnav [data-zu=start]');
  assert.equal(await page.text('.haupt .sign'), 'Zu den Trainings');
  await page.click('.haupt .sign');
  assert.equal(await page.text('.titel'), 'Training');
  assert.equal(await page.run(() => document.querySelectorAll('.karten .sign').length), 3);
});

check('Activator: Im Log läuft die UTC-Zeit mit und steht bei jedem QSO', { activator: operating }, async (page) => {
  await activate(page);
  const now = () => new Date().toISOString().slice(11, 16);
  const before = now();
  const shown = await page.text('[data-uhr]');
  await logQso(page, { call: 'DL1XYZ', given: '559', received: '579' });
  const saved = await page.text('.qso .utc');
  for (const time of [shown, saved]) assert.ok([before, now()].includes(time), time);
});

check('Stil: «Abendrot» gilt sofort und bleibt, «Topo» ist Vorgabe, hell und dunkel gelten für beide', {}, async (page) => {
  const look = () => page.run(() => {
    const { stil, theme } = document.documentElement.dataset;
    return [stil, theme, getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()];
  });
  await page.click('.zahnrad');
  await page.click('[data-gruppe=darstellung]');
  await page.click('[data-wert=hell]');
  assert.deepEqual(await look(), ['topo', 'hell', '#e6ece5']);
  await page.click('[data-wert=abendrot]');
  assert.deepEqual(await look(), ['abendrot', 'hell', '#f8ddd2']);
  assert.equal(await page.run(() => document.querySelector('[data-wert=abendrot]').getAttribute('aria-pressed')), 'true');
  await page.click('[data-wert=dunkel]');
  assert.deepEqual(await look(), ['abendrot', 'dunkel', '#121938']);
  assert.equal(await page.run(() => JSON.parse(localStorage['cw-trainer']).settings.style), 'abendrot');
  await page.click('[data-wert=topo]');
  assert.deepEqual(await look(), ['topo', 'dunkel', '#0e1712']);
});

check('Erster Start: Die Einrichtung erscheint, Hell und Dunkel lassen sich dort wählen', { profile: null }, async (page) => {
  assert.equal(await page.run(() => document.querySelectorAll('.schritte li').length), 4);
  await page.click('[data-setze=theme][data-wert=dunkel]');
  assert.equal(await page.run(() => document.documentElement.dataset.theme), 'dunkel');
});

check('Erster Start: vier Schritte bis zum Intro, auch ohne Interface, alles ist gespeichert', { profile: null }, async (page) => {
  const next = () => page.click('.smain .sign');
  await page.click('[data-setze=style][data-wert=abendrot]');
  assert.equal(await page.run(() => document.documentElement.dataset.stil), 'abendrot');
  await next();
  await page.type('Heidi', '#p-name');
  await page.type('hb9abc', '#p-call');
  await next();
  assert.match(await page.text('[data-verbhilfe]'), /^Dein Interface ist verbunden/);
  await page.plug(false);
  assert.match(await page.text('[data-probe]'), /ohne Interface weitermachen/);
  assert.equal(await page.run(() => document.querySelectorAll('.anschluss svg').length), 2);
  assert.equal(await page.run(() => document.querySelector('.verbzeile > .verb').checkVisibility()), false, 'das Bild genügt');
  await page.click('.anschluss summary');
  assert.match(await page.text('.anschluss details'), /PlatformIO/);
  await page.plug(true);
  await page.click('[data-setze=key][data-wert=straight]');
  assert.equal(await page.run(() => document.querySelectorAll('[data-lampe]').length), 1);
  await page.click('[data-setze=output][data-wert=komplett]');
  await next();
  await page.click('[data-tu=zurueck]');
  assert.equal(await page.text('h1'), 'Taste und Ton einrichten');
  await next();
  await next();
  assert.match(await page.text('h1'), /Intro/);
  const { settings, profile } = await page.stored();
  assert.deepEqual([settings.style, settings.key, settings.output, settings.language], ['abendrot', 'straight', 'komplett', 'de']);
  assert.deepEqual([profile.name, profile.call, 'key' in profile], ['Heidi', 'HB9ABC', false]);
});

// ---- Sprache ----

const DEUTSCH = /[äöüÄÖÜ«»]|\b(und|der|die|das|dein|deine|nicht|mit|ohne|Rufzeichen|Taste|Tempo|Punkte|undefined)\b/;

check('Sprache: Der Schalter im Profil gilt sofort für die ganze App und bleibt, Deutsch ist Vorgabe', {}, async (page) => {
  const lang = () => page.run(() => document.documentElement.lang);
  assert.equal(await lang(), 'de-CH');
  await page.click('.zahnrad');
  await page.click('.gruppen [data-gruppe=profil]');
  await page.click('[data-setze=language][data-wert=en]');
  assert.equal(await lang(), 'en');
  assert.equal(await page.text('.titel'), 'Settings');
  assert.equal((await page.stored()).settings.language, 'en');
  assert.equal(await page.run(() => document.activeElement.dataset.wert), 'en', 'Fokus bleibt auf dem Schalter');

  // Jede Seite samt Hinweisen beim Darüberfahren und Texten für Vorleseprogramme
  const german = (where) => page.run((source) => {
    const root = document.getElementById('app').cloneNode(true);
    for (const own of root.querySelectorAll('[data-wert=de]')) own.remove(); // «Deutsch» heisst in jeder Sprache so
    const all = [root.textContent, ...[...root.querySelectorAll('*')].flatMap((el) => ['title', 'aria-label', 'placeholder'].map((n) => el.getAttribute(n) ?? ''))];
    return all.filter((t) => new RegExp(source).test(t)).map((t) => t.slice(0, 300));
  }, DEUTSCH.source).then((found) => assert.deepEqual(found, [], where));
  for (const group of ['ton', 'training', 'taste', 'profil', 'darstellung', 'version']) {
    await page.click(`.gruppen [data-gruppe=${group}]`);
    await german(`Einstellungen, ${group}`);
  }
  for (const to of ['start', 'bereit', 'hilfe']) { await page.click(`.mainnav [data-zu=${to}]`); await german(to); }
  for (const topic of ['act', 'kurz', 'taste', 'check']) { await page.click(`[data-thema=${topic}]`); await german(`Hilfe, ${topic}`); }
  for (const to of ['keyer', 'block', 'activator']) {
    await page.click('.mainnav [data-zu=bereit]');
    await page.click(`.karten [data-zu=${to}]`);
    await german(to);
  }
  await page.click('.mainnav [data-zu=intro]');
  await german('Intro');
  await page.press('Escape');

  await page.click('.mainnav [data-zu=bereit]');
  await page.click('.karten [data-zu=block]');
  await page.mark();
  await page.click('[data-tu=los]');
  await german('Training');
  await answer(page, await listen(page));
  await page.until(phase.richtig);
  assert.match(await page.text('.hinweis'), /^\+\d+ points, first time$/);
  await german('Training, richtig');
  await page.press('Escape');
  assert.doesNotMatch(await page.text('#frage'), DEUTSCH);
  await page.click('#frage .btn', 'End and show results');
  await german('Auswertung');
});

check('Sprache: Der Activator ist mit englischer Oberfläche durchgehend englisch', { activator: operating, settings: { language: 'en' } }, async (page) => {
  await activate(page);
  assert.match(await page.text('.hinweis'), /^Call with your Morse key/);
  assert.doesNotMatch(await page.text(), DEUTSCH);
  await logQso(page, { call: 'DL1XYZ', given: '559', received: '579' });
  assert.equal(await page.text('[data-logtext]'), 'Saved.');
  await page.press('Escape');
  await page.click('#frage .btn', 'End and show results');
  assert.match(await page.text(), /This QSO did not take place/);
  assert.doesNotMatch(await page.text(), DEUTSCH);
});

for (const [system, language] of [['de-DE', 'de'], ['en-GB', 'en'], ['fr-CH', 'fr'], ['it-CH', 'en']]) check(`Erster Start: Ein Rechner mit ${system} beginnt mit ${language}`, { profile: null, system }, async (page) => {
  assert.equal(await page.run(() => document.querySelector('[data-setze=language][aria-pressed=true]').dataset.wert), language);
});

check('Bestehendes Profil ohne gespeicherte Sprache bleibt Deutsch, auch auf einem englischen Rechner', { system: 'en-US' }, async (page) => {
  assert.equal(await page.run(() => document.documentElement.lang), 'de-CH');
});

check('Erster Start: Die Sprache lässt sich gleich zu Beginn wählen', { profile: null }, async (page) => {
  await page.click('.smain [data-setze=language][data-wert=en]');
  assert.equal(await page.text('h1'), 'Welcome to Dit2Summit');
  assert.equal(await page.run(() => document.querySelectorAll('[data-info]').length), 0, 'hier braucht es keine Erklärungen');
  assert.doesNotMatch((await page.text()).replace('Deutsch', ''), DEUTSCH);
  await page.click('.smain [data-setze=language][data-wert=fr]');
  assert.equal(await page.text('h1'), 'Bienvenue dans Dit2Summit');
  assert.equal(await page.run(() => document.documentElement.lang), 'fr-CH');
});

check('Intro: «Zurück» führt wieder zur Station, von der man kam', {}, async (page) => {
  const shown = () => page.run(() => [...document.querySelectorAll('[data-szene]')].findIndex((el) => !el.hidden));
  const current = () => page.run(() => document.querySelector('[aria-current=step]').dataset.station);
  await page.click('.mainnav [data-zu=intro]');
  for (const [station, target] of [[2, 'einstellungen'], [5, 'bereit']]) {
    const leave = async () => {
      await page.click(`[data-station="${station}"]`);
      await page.click(`[data-szene="${station}"] [data-zu=${target}]`);
      assert.equal(await page.text('.zurueck'), '← Zurück: Intro');
    };
    await leave();
    await page.click('.zurueck');
    assert.equal(await shown(), station);
    assert.equal(await current(), String(station));
    await page.click('[data-tu=introZurueck]');
    assert.equal(await shown(), station - 1, 'die Knöpfe wirken weiter');
    await leave();
    await page.press('Escape');
    assert.equal(await shown(), station, 'Esc macht dasselbe');
  }
  await page.press('Escape');
  assert.equal(await page.run(() => document.querySelector('.nav[aria-current]').dataset.zu), 'start');
  await page.click('.mainnav [data-zu=intro]');
  assert.equal(await shown(), 0, 'über das Menü beginnt es von vorn');
});

check('Version: Tabelle in der gewählten Sprache, kopierter Text auf Englisch und ohne persönliche Angaben', { settings: { output: 'komplett', hz: 680, qsb: 'stark', sidetone: 8 } }, async (page) => {
  await page.run(() => {
    window.huelle = {
      sprache() {}, system: async () => ({ version: '1.2.3', built: '2026-12-30', os: 'macOS 27.3', arch: 'arm64', cpu: 'Apple M9' }),
      kopieren: async (text) => { window.kopie = text; return true; }, problemMelden() { window.gemeldet = true; },
    };
    dispatchEvent(new ErrorEvent('error', { message: 'Kaputt bei René, HB9ABC in /Users/rene/x.txt', filename: 'cwtrainer://app/js/x.js', lineno: 7 }));
    dispatchEvent(new ErrorEvent('error', { message: 'Kaputt bei René, HB9ABC in /Users/rene/x.txt', filename: 'cwtrainer://app/js/x.js', lineno: 7 }));
  });
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=version]');
  await page.advance(10);
  const rows = await page.run(() => Object.fromEntries([...document.querySelectorAll('.angaben tr')].map((r) => [r.cells[0].textContent, r.cells[1].textContent])));
  assert.equal(rows.Version, '1.2.3');
  assert.equal(rows['Gebaut am'], '30.12.2026');
  assert.equal(rows.Prozessor, 'Apple M9 (arm64)');
  assert.equal(rows.Seitenton, '680 Hz');
  assert.equal(rows.Tonausgabe, 'Rechner');
  assert.equal(rows['Lautstärke Seitenton'], '8');
  assert.equal(rows.QSB, 'stark');
  assert.match(rows['Interface-Version'], /^4 \(aktuell\)$/);
  assert.deepEqual(await page.run(() => [...document.querySelectorAll('.oben h2')].map((h) => h.textContent)), ['Dit2Summit App', 'Interface', 'Rechner']);
  await page.click('[data-tu=supportKopieren]');
  await page.advance(10);
  assert.match(await page.text('[data-kopiert]'), /^Kopiert/);
  const text = await page.run(() => window.kopie);
  assert.match(text, /^```\nDit2Summit details, .+UTC[+-]/);
  assert.match(text, /Sidetone +680 Hz/);
  assert.match(text, /Kaputt bei \[…\], \[…\] in \[path\] \(x\.js:7\) \(2×\)/);
  assert.doesNotMatch(text, /René|HB9ABC|undefined|Users|Rechner|stark/);
  await page.click('[data-tu=problemMelden]');
  assert.equal(await page.run(() => window.gemeldet), true);
  await page.plug(false);
  assert.match(await page.text('[data-version]'), /nicht verbunden/);
  await page.advance(1500);
  assert.equal((await page.stored()).errors.length, 1, 'Fehler bleiben nach dem Beenden');
  await page.run(() => { window.pruef.errors.length = 0; }); // die zwei oben waren Absicht
});

check('Zurück: Von jedem Knopf und Link auf jeder Seite führen «Zurück» und Esc wieder dorthin', { activator: { ref: 'HB/BE-105' } }, async (page) => {
  // Kleines Fenster, damit auch die Scrollstelle geprüft ist
  await page.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 640, deviceScaleFactor: 1, mobile: false });
  const failed = await page.run(async () => {
    const all = (selector) => [...document.querySelectorAll(selector)];
    const wait = () => window.pruef.advance(1);
    const click = async (el) => { el.click(); await wait(); };
    const esc = async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(); };
    /** Seite, Gruppe, Thema, Station und Stelle: alles, was gleich sein muss */
    const place = () => [document.querySelector('h1').textContent, ...all('.themen [aria-pressed=true], [aria-current]').map((el) => el.dataset.thema ?? el.dataset.gruppe ?? el.dataset.station ?? el.dataset.zu ?? el.dataset.tu), Math.round(scrollY)].join(' ');
    const nav = (to) => document.querySelector(`.mainnav [data-zu=${to}]`);
    const start = async () => { while (!nav('start')) await esc(); await click(nav('start')); };
    const pages = {
      Übersicht: [], Training: [() => nav('bereit')], Intro: [() => nav('intro')],
      ...Object.fromEntries(['keyer', 'block', 'activator'].map((to) => [to, [() => nav('bereit'), () => document.querySelector(`.karten [data-zu=${to}]`)]])),
      Spotten: [() => nav('bereit'), () => document.querySelector('.karten [data-zu=activator]'), () => document.querySelector('[data-spotten]')],
      ...Object.fromEntries(['train', 'act', 'kurz', 'taste', 'check', 'app'].map((k) => [`Hilfe ${k}`, [() => nav('hilfe'), () => document.querySelector(`[data-thema=${k}]`)]])),
      ...Object.fromEntries(['profil', 'taste', 'ton', 'training', 'darstellung', 'version'].map((k) => [`Einstellungen ${k}`, [() => document.querySelector('.zahnrad'), () => document.querySelector(`.gruppen [data-gruppe=${k}]`)]])),
    };
    const found = [];
    let count = 0;
    let scrolled = 0;
    for (const [name, path] of Object.entries(pages)) {
      const open = async () => { await start(); for (const to of path) await click(to()); };
      await open();
      const total = all('#app button[data-zu]').length;
      for (let i = 0; i < total; i++) {
        for (const [how, back] of [['Zurück', () => click(document.querySelector('.zurueck') ?? document.querySelector('.kopf .zu'))], ['Esc', esc]]) {
          await open();
          const button = all('#app button[data-zu]')[i];
          const scene = button.closest('[data-szene]')?.dataset.szene;
          if (scene) await click(document.querySelector(`[data-station="${scene}"]`));
          button.scrollIntoView({ block: 'center', behavior: 'instant' });
          const before = place();
          const title = document.querySelector('h1').textContent;
          await click(button);
          if (document.querySelector('h1').textContent === title) continue; // die Seite selbst im Menü
          if (name === 'Spotten') continue; // führt nur zurück zur Vorbereitung
          // Unterwegs ein anderes Thema oder eine andere Gruppe wählen und von dort nochmals weg und zurück
          const other = all('.themen button[aria-pressed=false]').at(-1);
          if (other) await click(other);
          count++;
          if (!before.endsWith(' 0')) scrolled++;
          await back();
          if (place() !== before) found.push(`${name}, «${button.textContent.trim()}», ${how}: ${place()} statt ${before}`);
        }
      }
    }
    return { found, count, scrolled };
  });
  assert.ok(failed.count > 100, `nur ${failed.count} Sprünge geprüft`);
  assert.ok(failed.scrolled > 10, `nur ${failed.scrolled} davon mit gescrollter Seite`);
  assert.deepEqual(failed.found, []);
});

check('Zurück: Jede besuchte Seite behält Gruppe und Thema, auch über mehrere Schritte', {}, async (page) => {
  const pressed = () => page.run(() => { const el = document.querySelector('.themen [aria-pressed=true]'); return el.dataset.thema ?? el.dataset.gruppe; });
  await page.click('.zahnrad');
  await page.click('.gruppen [data-gruppe=darstellung]');
  await page.click('.mainnav [data-zu=hilfe]');
  await page.click('[data-thema=act]');
  await page.click('.txt .link[data-gruppe=ton]');
  await page.click('.mainnav [data-zu=bereit]');
  await page.click('.mainnav [data-zu=hilfe]');
  await page.click('[data-thema=check]');
  const seen = [];
  for (let i = 0; i < 4; i++) { await page.click('.zurueck'); if (i !== 0) seen.push(await pressed()); }
  assert.deepEqual(seen, ['ton', 'act', 'darstellung']);
});

const almost = [{ date: new Date().toISOString(), wpm: 15, points: 500, rate: 0.5, duration: 30 * 60000 - 1, complete: true, results: [] }]; // gleich ist Znüni
/** Bricht einen Block nach einem Rufzeichen ab */
async function shortBlock(page) {
  await startBlock(page);
  await answer(page, await listen(page));
  await page.until(phase.richtig);
  await page.press('Escape');
  await page.click('.dlg .btn:last-child');
}

check('Berggeissen nach dem Training: Klick überspringt nur die Szene', { sessions: almost }, async (page) => {
  await shortBlock(page);
  assert.match(await page.text('#logo'), /Zeit für Znüni\s+Du hast heute schon 30 Minuten geübt/);
  await page.click('#logo .sign');
  assert.equal(await page.run(() => !!document.querySelector('#logo') || document.querySelector('#app').inert), false);
  await page.advance(8000); // Nach dem Überspringen kommt nichts mehr nach.
  assert.equal(await page.text('h1'), 'Block vorzeitig beendet');
});

check('Berggeissen nach dem Training: In den Einstellungen ausgeschaltet, kommt keine Szene', { sessions: almost }, async (page) => {
  await page.click('.rail .zahnrad');
  await page.click('.gruppen [data-gruppe=darstellung]');
  await page.click('[data-setze=goats][data-wert=aus]');
  await shortBlock(page);
  assert.equal(await page.run(() => !!document.querySelector('#logo')), false);
  assert.equal(await page.text('h1'), 'Block vorzeitig beendet');
});

check('Status-LED: Lebenszeichen jede Sekunde, 0 beim Beenden, keines an ältere Interface-Software', {}, async (page) => {
  const beats = async () => (await page.sent()).filter((m) => m[1] === 29).map((m) => m[2]);
  await page.mark();
  await page.advance(5000);
  assert.deepEqual(await beats(), [3, 3, 3, 3, 3]);
  await page.mark();
  await page.run(() => { dispatchEvent(new Event('pagehide')); document.dispatchEvent(new Event('visibilitychange')); });
  await page.advance(3000);
  assert.deepEqual(await beats(), [0], 'nach der 0 kommt nichts mehr');
  await page.run(() => dispatchEvent(new Event('pageshow')));
  await page.plug(false);
  await page.run(() => { window.cw.fassung = 3; });
  await page.plug(true);
  await page.advance(1);
  await page.mark();
  await page.advance(5000);
  assert.deepEqual(await beats(), []);
});

check('Seitenton: Ohne eigene Wahl gelten 650 Hz', { settings: { hz: undefined } }, async (page) => {
  const tone = () => page.run(() => window.cw.empfangen.filter((m) => m[1] === 21).at(-1)[2]);
  assert.equal(await tone(), 65);
});
