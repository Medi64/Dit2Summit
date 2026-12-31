import { T, LANGUAGES, setLanguage } from './texte.js';
import { openFlasher } from './flashfenster.js';
import { store, save, onSave, UNLIMITED } from './store.js';
import { Player, Sidetone } from './audio.js';
import { BoardPlayer } from './boardplayer.js';
import { Interface } from './midi.js';
import { NOTE } from './decoder.js';
import { UNREADABLE } from './morse.js';
import { Session, BLOCK_SIZE } from './session.js';
import { buildBlock, parseAdif } from './callsigns.js';
import { recommend } from './scoring.js';
import { celebration, position, practisedToday, sendingBehind } from './plan.js';
import { record, empty, bounceCard } from './prellen.js';
import { FreeKeyer } from './keyer.js';
import { createIntro } from './intro.js';
import { createActivator } from './aktivierung.js';
import { OPENING, playScene } from './szenen.js';
import { SYMBOLE, closeButton } from './symbole.js';
import { SWING } from './activator.js';
import { closeInfo, explain, fillInfo, infoPanel, pageTitle, startPage, toggleInfo } from './info.js';
import { details, logError, logFlashError, supportText, watchErrors } from './support.js';
import { connectionHelp } from './anschluss.js';
import { esc, overview, welcome, profileFields, planFields, planLabel, help, codes } from './seiten.js';

const app = document.getElementById('app');
const ask = document.getElementById('frage');
const $ = (selector) => app.querySelector(selector);
const s = store.settings;
setLanguage(s.language);
watchErrors();

/** Kommt der ganze Ton aus dem Rechner, auch der Seitenton? Am Interface hängt dann nur die Taste. */
const allLocal = () => s.output === 'komplett';
const player = new Player(() => s.callVolume / 10);
const sidetone = new Sidetone();
let view = store.profile ? 'start' : 'profil';
let session = null;
let result = null;
let logbookError = false;
let measure = 'quote';
let topic = 'train';
let group = 'ton'; // Gruppe auf der Seite «Einstellungen»
let groupBefore = ''; // die Gruppe davor, solange «Morsetaste» über das Tastensymbol geöffnet ist
let step = 0;
let draft = newDraft();

const clock = { now: () => performance.now(), after: (ms, fn) => setTimeout(fn, ms), cancel: (id) => clearTimeout(id) };

// ---- Interface ----

let question = false;
let closeEnding = null; // Rückfrage zu «Beenden» im Block ist offen
let scene = null;
let bounceTimer;
let keyer = null; // nur auf der Seite «CW-Keyer»
const device = new Interface({
  onKey(note, on, t) {
    // Den Zustand des Rings meldet das Interface beim Verbinden von selbst, das ist kein Tastendruck.
    if (note === NOTE.RING) return ringChanged(on);
    sidetone.key(on, t); // zuerst, damit der Ton möglichst früh kommt
    if (on) scene?.();
    session?.key(note, on, t);
    keyer?.key(note, on, t);
    activator.key(note, on, t);
    const lamp = $(`[data-lampe="${note}"]`);
    if (lamp) lamp.dataset.an = on ? 'ja' : 'nein';
  },
  onBounce(contact, ms) {
    if (!record(store.bounces, contact, ms, device.settings?.key)) return;
    clearTimeout(bounceTimer);
    bounceTimer = setTimeout(save, 2000); // nicht bei jedem Tastendruck speichern
    showBounces();
  },
  onStatus(status) {
    if (status === 'gesperrt') logError('MIDI access denied or not available');
    if (status !== 'verbunden') { sidetone.release(); ringChanged(false); if (session && !session.paused) session.pause(); }
    for (const el of app.querySelectorAll('.verb')) { el.dataset.s = status; el.title = T.verbindung[status]; el.setAttribute('aria-label', el.matches('button') ? T.verbindungKlick(el.title) : el.title); }
    const help = $('[data-verbhilfe]');
    if (help && help.dataset.stand !== status) help.outerHTML = connection(); // sonst klappte eine offene Anleitung zu
    const probe = $('[data-probe]');
    if (probe) probe.textContent = status === 'verbunden' ? T.profil.probe : T.profil.ohne;
    showOutputHint();
    showVersion();
    showBounces();
    if (session) updateTraining();
    activator.sync();
  },
});
const board = new BoardPlayer((data, t) => device.play(data, t), () => s.callVolume / 10);
const useBoard = () => s.output === 'interface' && device.canPlay;
const outputHint = () => (allLocal() ? T.einstellungen.ausgabeKomplett(sidetone.delay) : device.status === 'verbunden' && !device.canPlay ? T.einstellungen.ausgabeAlt : '');
function showOutputHint() { const el = $('[data-ausgabehilfe]'); if (el) el.textContent = outputHint(); }
/** Kurz nach dem Start kennt der Rechner die Verzögerung nur ungefähr, darum bleibt die Anzeige aktuell. */
let delayTimer = null;
function followDelay() {
  clearTimeout(delayTimer);
  if (!['einstellungen', 'profil'].includes(view) || !allLocal()) return;
  delayTimer = setTimeout(() => { showOutputHint(); showVersion(); followDelay(); }, 1000);
}

/** Reiter «Version». system beschreibt App und Rechner, die Hülle liefert es einmal. */
let system = null;
const supportState = () => ({ system, device, delay: allLocal() ? sidetone.delay : null });
/** Laden der Interface-Software direkt in der Karte «Interface». Unter Windows geht es nur von Hand, dort führt der Knopf zur Anleitung. */
const flashButton = () => `<div class="knoepfe"><button class="btn" ${window.huelle && !window.huelle.flasher ? 'data-zu="hilfe" data-hilfe="taste" data-ziel="laden"' : 'data-tu="flashen"'}>${T.hilfe.knopf}</button></div><p class="klein" role="status"></p>`;
const versionCard = ([title, rows], i) => `<section class="karte fest"><h2>${title}</h2>${rows.length ? `<table class="angaben"><tbody>${rows.map(([name, value]) => `<tr><th scope="row">${esc(name)}</th><td>${esc(String(value))}</td></tr>`).join('')}</tbody></table>` : `<p>${T.version.keine}</p>`}${i === 1 ? flashButton() : ''}</section>`;
function versionCards() {
  const cards = details(T, supportState()).map(versionCard);
  const errors = cards.pop();
  return `<div class="oben">${cards.splice(0, 3).join('')}</div><div class="spalten">${cards.join('')}</div>${errors}`; // App, Interface und Rechner stehen immer zuoberst
}
function showVersion() { const box = $('[data-version]'); if (box) box.innerHTML = versionCards(); }
async function loadSystem() {
  system ??= await window.huelle?.system?.() ?? null;
  showVersion();
}
const bounces = () => bounceCard(store.bounces, s, device.status === 'verbunden' && !device.canMeasure ? T.prellen.alt : '', `<h2>${T.prellen.titel}</h2>`, '');
function showBounces() { const card = $('[data-prellen]'); if (card) card.innerHTML = bounces(); }
/** Gibt die Gegenstation mit einem Straight Key? Bei «gemischt» entscheidet der Zufall. */
const straightCall = () => s.callKey === 'straight' || (s.callKey === 'gemischt' && Math.random() < 0.5);
const conditions = () => ({ wpm: s.wpm, hz: s.hz, extraGap: s.extraGap, qsb: s.qsb, qrm: s.qrm, qrn: s.qrn, swing: straightCall() ? SWING : 0 });
function configure() {
  device.configure({ ...s, ...(question && { key: 'straight' }), ...(allLocal() && { sidetone: 0 }) });
  sidetone.configure(allLocal() ? { hz: s.hz, volume: s.sidetone / 10 } : null);
}

let ringTimer = null;
function ringChanged(closed) {
  clearTimeout(ringTimer);
  if (!closed) return;
  ringTimer = setTimeout(() => { if (s.key === 'paddle' && !question && !ask.firstChild) openQuestion(); }, 3000);
}

/** Meldung am unteren Rand, solange sich nichts speichern lässt. Geschlossen kommt sie beim nächsten Fehlschlag wieder. */
onSave((ok) => {
  const box = document.getElementById('meldung');
  if (ok) box.innerHTML = '';
  else if (!box.firstChild) {
    logError('Saving failed, storage full or blocked', false);
    box.innerHTML = `<p>${T.nichtGespeichert}</p><button class="btn zu" title="${T.schliessen}" aria-label="${T.schliessen}">${SYMBOLE.schliessen}</button>`;
    box.lastChild.onclick = () => { box.innerHTML = ''; };
  }
});

/** Rückfrage über der Seite. escape ist die Nummer des Knopfs, der auch für Esc gilt. Gibt eine Funktion zum Schliessen zurück. */
function openDialog({ title, texts, buttons, escape }) {
  const before = document.activeElement;
  ask.innerHTML = `<div class="decke"><div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="ft" aria-describedby="fp"><h2 id="ft">${title}</h2><div id="fp">${texts.map((t) => `<p>${t}</p>`).join('')}</div>
<div class="knoepfe">${buttons.map((b) => `<button class="btn${b.main ? ' voll' : ''}">${b.text}</button>`).join('')}</div></div></div>`;
  app.inert = true;
  const all = [...ask.querySelectorAll('button')];
  all.forEach((el, i) => { el.onclick = buttons[i].run; });
  ask.onkeydown = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); buttons[escape].run(); }
    if (e.key === 'Tab') { e.preventDefault(); all[(all.indexOf(document.activeElement) + 1) % all.length].focus(); }
  };
  all[0].focus();
  return () => {
    ask.innerHTML = '';
    app.inert = false;
    if (before?.isConnected) before.focus();
  };
}

function openQuestion() {
  activator.closeEnding();
  closeEnding?.();
  closeEnding = null;
  question = true;
  session?.pause();
  activator.sync();
  configure();
  const choose = (key) => () => {
    question = false;
    s.key = key;
    save();
    configure();
    close();
    activator.sync();
    if (['einstellungen', 'profil'].includes(view)) render();
  };
  const close = openDialog({
    title: T.frage.titel, texts: [T.frage.text, T.frage.text2], escape: 1,
    buttons: [{ text: T.frage.umstellen, main: true, run: choose('straight') }, { text: T.frage.behalten, run: choose('paddle') }],
  });
}

// ---- Bausteine ----

const row = (title, key, values) => `<div><span>${explain(title, key)}</span><div class="opt" role="group" aria-label="${title}" style="margin-top:6px">${values.map((v) => `<button type="button" data-setze="${key}" data-wert="${v}" aria-pressed="${s[key] === v}">${T.werte[v]}</button>`).join('')}</div></div>`;
const noiseRows = () => { const e = T.einstellungen; return row(e.qsb, 'qsb', ['ohne', 'mittel', 'stark']) + row(e.qrm, 'qrm', ['ohne', 'mittel', 'stark']) + row(e.qrn, 'qrn', ['ohne', 'leicht']); };
const callKeyRow = () => row(T.einstellungen.gegenstation, 'callKey', ['straight', 'paddle', 'gemischt']);

const slider = (title, key, min, max, stepSize = 1) => `<div><div class="paar"><label for="r-${key}">${explain(title, key)}</label><b data-anzeige="${key}">${label(key)}</b></div><input type="range" id="r-${key}" data-regler="${key}" min="${min}" max="${max}" step="${stepSize}" value="${s[key]}"></div>`;
/** Aufschreiben, Wiederholungen und Wartezeit, in den Einstellungen und vor dem Block */
const procedureRows = () => { const e = T.einstellungen; return `${row(e.mitschreiben, 'notes', ['feld', 'ohne'])}${slider(e.wiederholungen, 'repetitions', 1, UNLIMITED.repetitions)}${slider(e.wartezeit, 'wait', 1, UNLIMITED.wait)}`; };

/** Schieber für Seitenton und Rufzeichen mit der Kette dazwischen. Beide sind gleich lang gezeichnet, gleiche Werte stehen darum an derselben Stelle. */
const volumePair = (own, calls) => `<div class="verbund">${slider(own, 'sidetone', 0, 10)}${chain()}${slider(calls, 'callVolume', 0, 10)}</div>`;
/** Kette zum Koppeln. Im CW-Keyer steht sie neben dem einzigen Schieber und zeigt, ob die Rufzeichen mitgehen. */
const chain = () => `<button type="button" class="kette" data-tu="koppeln" aria-pressed="${s.coupled}" title="${T.pegel.koppeln}" aria-label="${explain(T.pegel.koppeln, 'coupled')}">${SYMBOLE.kette}</button>`;
/** Setzt eine Lautstärke, gekoppelt beide. Die Rufzeichen werden nie ganz stumm, gekoppelt gilt das auch für den Seitenton. */
function setVolume(key, value) {
  const keys = s.coupled ? ['sidetone', 'callVolume'] : [key];
  const least = keys.includes('callVolume') ? 1 : 0;
  for (const k of keys) {
    s[k] = Math.max(least, value);
    const input = $(`[data-regler="${k}"]`);
    if (!input) continue;
    input.value = s[k];
    $(`[data-anzeige="${k}"]`).textContent = label(k);
  }
  save();
  if (keys.includes('sidetone')) configure();
  if (keys.includes('callVolume')) { board.adjust(); player.adjust(); }
}

/** Lautstärken zum Verstellen während des Übens */
const volumes = (calls, tempo = '') => `<div class="pegel" role="group" aria-label="${T.pegel.titel}">${tempo}${calls ? volumePair(T.pegel.mithoerton, T.pegel.rufzeichen) : `<div class="verbund allein">${slider(T.pegel.mithoerton, 'sidetone', 0, 10)}${chain()}</div>`}</div>`;

/** Module stehen im Menü unter «Training» */
const MODULES = ['block', 'keyer', 'activator'];
const pageName = (page) => ({ block: T.start.titel, keyer: T.keyer.titel, activator: T.activator.name })[page] ?? T.nav[page];
/** Hinweis zum Interface, leer solange es verbunden ist */
const connection = () => `<div data-verbhilfe data-stand="${device.status}">${connectionHelp(device.status, view === 'profil')}</div>`;
/** Morsetaste als Zeichen für das Interface: grün verbunden, grau und durchgestrichen getrennt */
const status = () => `<span class="verb" role="img" data-s="${device.status}" title="${T.verbindung[device.status]}" aria-label="${T.verbindung[device.status]}">${SYMBOLE.interface}</span>`;
/** Dasselbe unten in der Seitenleiste, ein Klick führt zu den Einstellungen der Morsetaste */
const statusButton = () => `<button class="verb" data-tu="morsetaste"${view === 'einstellungen' && groupBefore ? ' aria-current="page"' : ''} data-s="${device.status}" title="${T.verbindung[device.status]}" aria-label="${T.verbindungKlick(T.verbindung[device.status])}">${SYMBOLE.interface}</button>`;
const settingsButton = () => `<button class="zahnrad" data-tu="zahnrad" title="${T.nav.einstellungen}" aria-label="${T.nav.einstellungen}"${view === 'einstellungen' && !groupBefore ? ' aria-current="page"' : ''}>${SYMBOLE.einstellungen}</button>`;
const shell = (content) => `<div class="rail" data-menu="zu"><div class="brand">${T.app}</div><button class="btn menu" aria-expanded="false" data-tu="menu">${T.menu}</button>
<nav class="mainnav" aria-label="${T.hauptnavigation}">${Object.entries(T.nav).filter(([k]) => k !== 'einstellungen').map(([k, t]) => `<button class="nav" data-zu="${k}"${view === k || (MODULES.includes(view) && k === 'bereit') ? ' aria-current="page"' : ''}>${t}</button>`).join('')}</nav><div class="railfuss">${statusButton()}${settingsButton()}</div></div><main class="haupt">${trail.length ? `<button class="zurueck" data-tu="back"><span aria-hidden="true">←</span> ${T.zurueck(pageName(trail.at(-1).view))}</button>` : ''}${content}</main>`;
/** Link neben den angezeigten Werten, überall gleich */
const settingsLink = (to) => `<button type="button" class="link" data-zu="einstellungen" data-gruppe="${to}">${T.start.aendern}</button>`;
/** Knopf oben links in den Auswertungen */
const toTraining = () => closeButton('data-tu="zumTraining"', T.zurueck(T.nav.bereit));
/** Höhe einer Stufe im Höhenprofil, wie im Entwurf */
const stair = (k) => Math.round(16 + 54 * (k / (BLOCK_SIZE - 1)) ** 1.25 + 7 * Math.sin(k * 1.9));
const profile = (states) => `<div class="profil">${states.map((state, k) => `<div data-s="${state}" style="--h:${stair(k)}" title="${T.training.fortschritt(k + 1, states.length)}: ${T.training.stufe[state]}"></div>`).join('')}</div>`;
const states = (results, running) => Array.from({ length: BLOCK_SIZE }, (_, k) => results[k]?.state ?? (running && k === results.length ? 'jetzt' : 'offen'));

// ---- Activator ----

const activator = createActivator({
  app, s, store, save, go, shell, settingsLink, toTraining, status, volumes, clock, hush, updateSound, openDialog, celebrate,
  play(text, how, done) { hush(); (useBoard() ? board : player).play(text, how, done); },
  unlock: () => player.unlock(),
  isConnected: () => device.status === 'verbunden',
  hasQuestion: () => question,
});

const intro = createIntro({ app, call: () => store.profile?.call, close: () => (trail.length ? back() : go('start')) });

// ---- Bildschirme ----

const views = {
  ...activator.views,
  intro: intro.view,
  start: () => shell(overview(store.profile, store.sessions, s, measure)),
  profil: () => welcome(step, draft, {
    look: () => { const e = T.einstellungen; return row(e.sprache, 'language', Object.keys(LANGUAGES)) + row(e.stil, 'style', ['topo', 'abendrot']) + row(e.farben, 'theme', ['hell', 'dunkel', 'system']); },
    key: () => { const e = T.einstellungen; return `<div class="verbzeile">${status()}${connection()}</div>${row(T.profil.taste, 'key', ['paddle', 'straight'])}
<div><span data-probe>${device.status === 'verbunden' ? T.profil.probe : T.profil.ohne}</span><div class="lampen" style="margin-top:8px">${(s.key === 'paddle' ? [[NOTE.DIT, e.punkt], [NOTE.DAH, e.strich]] : [[NOTE.STRAIGHT, e.straight]]).map(([note, t]) => `<span data-lampe="${note}"><i></i>${t}</span>`).join('')}</div></div>
${row(e.ausgabe, 'output', ['interface', 'komplett'])}<p class="mut klein" data-ausgabehilfe>${outputHint()}</p>${slider(e.mithoerton, 'sidetone', 0, 10)}`; },
  }),
  hilfe: () => shell(help(topic)),

  bereit() {
    const newest = store.sessions.findLast((x) => x.type !== 'activator');
    const activation = store.sessions.findLast((x) => x.type === 'activator');
    return shell(`<div class="zeile"><h1 class="titel">${T.module.titel}</h1></div>${connection()}
<div class="karten"><section class="karte"><h2>${T.keyer.titel}</h2><p>${T.keyer.lead}</p><p>${T.keyer.bedingungen(s, T.werte[s.key])} ${settingsLink('ton')}</p><div class="knoepfe unten"><button class="sign" data-zu="keyer" aria-label="${T.keyer.titel}: ${T.module.starten}">${T.module.starten}</button></div></section>
<section class="karte"><h2>${T.start.titel}</h2><p>${T.start.lead}</p><p>${T.start.naechster}${T.doppelpunkt} ${T.bedingungen(s)}, ${T.werte[s.key]} ${settingsLink('ton')}</p>
${newest ? `<p class="mut">${T.start.zuletzt}: ${T.training.punkte(newest.points)}, ${newest.complete ? T.start.quote(newest.rate) : T.start.abgebrochen}</p>` : ''}<div class="knoepfe unten"><button class="sign" data-zu="block" aria-label="${T.start.titel}: ${T.module.starten}">${T.module.starten}</button></div></section>
<section class="karte"><h2>${T.activator.name}</h2><p>${T.activator.modul}</p>${activation ? `<p class="mut">${esc(T.activator.zuletzt(activation))}</p>` : ''}<div class="knoepfe unten"><button class="sign" data-zu="activator" aria-label="${T.activator.name}: ${T.module.starten}">${T.module.starten}</button></div></section></div>`);
  },

  keyer() {
    const x = T.keyer;
    return shell(`<div class="zeile"><div>${pageTitle(x.titel)}<p><span data-bedingungen>${x.bedingungen(s, T.werte[s.key])}</span> ${settingsLink('ton')}</p></div></div>${connection()}${infoPanel()}
<section class="karte voll freitext"><div class="mono" role="log" aria-label="${x.text}" data-freitext></div></section>
<p class="mut klein">${x.hilfe}</p>${volumes(false, slider(T.pegel.tempo, 'keyWpm', 10, 20))}<div class="knoepfe"><button class="btn" data-tu="keyerLeer">${x.loeschen}</button></div>`);
  },

  /** Vorbereitung eines Blocks, aufgebaut wie die des Activators */
  block() {
    const x = T.training;
    return shell(`<div class="vorbereitung"><div class="zeile"><div>${pageTitle(x.vorbereiten)}<p>${x.startText}</p></div><button class="sign" data-tu="los">${x.start}</button></div>${infoPanel()}
<div class="karten"><section class="karte"><h2>${T.activator.band}</h2>${noiseRows()}${callKeyRow()}
<p class="mut klein unten">${x.tempo(s)} ${settingsLink('ton')}</p></section>
<section class="karte"><h2>${T.einstellungen.ablauf}</h2>${procedureRows()}</section></div></div>`);
  },

  training() {
    const x = T.training;
    return `<header class="kopf">${closeButton('data-tu="beenden"', x.beenden)}<h1>${T.start.titel}</h1><span class="mut">${T.bedingungen(s)}</span><div class="kopfr">${status()}</div></header>
<main class="buehne"><div class="ph" aria-live="polite"></div>${s.notes === 'feld' ? `<input class="fld mono mitschrift" aria-label="${x.feld}" placeholder="${x.feld}" maxlength="15" autocomplete="off" spellcheck="false">` : ''}<div class="zeichen"></div><p class="fehlertext" role="status"></p><p class="hinweis"></p><div class="mut timing"></div></main>
<footer class="fuss"><div class="verlauf"><div class="paar"><b class="nr"></b><b class="pkt"></b></div><div class="stufen"></div></div>
${volumes(true)}<div><div class="reps"></div><div class="knoepfe"><button class="btn" data-tu="pause"><span></span><kbd class="kbd">P</kbd></button><button class="btn" data-tu="skip">${x.ueberspringen}<kbd class="kbd">${x.pfeil}</kbd></button></div></div></footer>`;
  },

  abschluss() {
    const a = T.abschluss;
    const { results, points, rate, timing, complete } = result;
    const ok = results.filter((r) => r.state === 'gut').length;
    const again = results.filter((r) => r.state !== 'gut');
    const tip = complete ? recommend(store.sessions, store.profile.to) : null;
    let advice = '';
    if (tip) {
      const [title, text, button] = tip.done ? [a.ziel, a.fertig(tip.wpm)] : tip.qsb ? [a.ziel, a.zielText(tip.wpm, tip.qsb), a.zielWeiter(tip.qsb)] : [a.griff(s.wpm), a.drei, a.weiter(tip.wpm)];
      advice = `<section class="karte empfehlung"><h2>${title}</h2><p>${text}</p>${sendingBehind(store.profile, store.sessions, s.keyWpm) ? `<p>${T.start.gebenFehlt(s.keyWpm, store.profile.keyTo)}</p>` : ''}${button ? `<div class="knoepfe"><button class="sign" data-tu="empfehlung">${button}</button>${tip.qsb ? '' : `<button class="btn" data-zu="block">${a.bleiben(s.wpm)}</button>`}</div>` : ''}</section>`;
    }
    const total = timing.gut + timing.knapp + timing.weit + timing.element;
    return `<header class="kopf">${toTraining()}<h1>${complete ? a.titel : a.abgebrochen}</h1><span class="mut">${T.bedingungen(s)}</span></header>
<main class="ende"><section class="karte gross"><div class="zeile" style="justify-content:flex-start;gap:20px 64px;align-items:flex-end"><div class="total">${points} <small>${a.punkte}</small></div><p style="font-size:22px;max-width:24em">${a.quote(ok, results.length, rate)}</p>${advice.includes('data-tu') ? '' : `<button class="sign" style="margin-left:auto" data-zu="block">${a.nochmals}</button>`}</div>${profile(states(results, false))}</section>
<div class="karten"><section class="karte"><h2>${a.wiederholung}</h2>${again.length ? again.map((r) => `<div class="paar"><span class="mono">${esc(r.call)}</span><span>${r.state === 'wdh' ? T.training.mal(r.repetitions) : T.training.stufe[r.state]}</span></div>`).join('') : `<p>${a.alles}</p>`}</section>
<section class="karte"><h2>${a.timing}</h2><p>${total ? a.timingText(timing) : a.timingLeer}</p></section>${advice}</div></main>`;
  },

  einstellungen() {
    const e = T.einstellungen;
    const logbook = s.source === 'logbuch' ? `<div class="zeile" style="gap:12px;justify-content:flex-start"><div class="knoepfe"><button class="btn" data-tu="logbuch">${e.logbuch}</button>${store.logbook.length ? `<button class="btn" data-tu="logbuchWeg">${e.logbuchWeg}</button>` : ''}</div><span class="klein" role="status">${logbookError ? e.logbuchLeer : e.logbuchStand(store.logbook.length)}</span><input type="file" accept=".adi,.adif,.txt" hidden></div>` : '';
    const card = (title, info, content) => `<section class="karte"><h2>${info ? explain(title, info) : title}</h2>${content}</section>`;
    const groups = {
      ton: () => `<section class="karte probe"><button class="sign" data-tu="probe">${e.probe}</button><p>${esc(e.probeText(store.profile.call))}</p></section><div class="karten">${card(e.ton, null, `${slider(e.hoehe, 'hz', 500, 800, 10)}${row(e.ausgabe, 'output', ['interface', 'komplett'])}<p class="mut klein" data-ausgabehilfe>${outputHint()}</p>${volumePair(e.mithoerton, e.rufzeichenton)}`)}
${card(e.tempo, null, `${slider(e.hoeren, 'wpm', 10, 20)}${slider(e.geben, 'keyWpm', 10, 20)}${slider(e.farnsworth, 'extraGap', 0, 10)}`)}
${card(e.stoerungen, 'stoerungen', noiseRows())}</div>`,
      training: () => `<div class="karten">${card(e.ablauf, null, `${row(e.quelle, 'source', ['generiert', 'logbuch'])}${logbook}${callKeyRow()}${procedureRows()}`)}</div>`,
      taste: () => `<div class="karten">${card(e.taste, null, `${row(e.steckt, 'key', ['paddle', 'straight'])}${s.key === 'paddle' ? row(e.modus, 'iambic', ['A', 'B']) + row(e.tausch, 'swap', [false, true]) : ''}`)}
${card(e.test, 'test', `<p>${e.testText}</p><div class="lampen">${[[NOTE.DIT, e.punkt], [NOTE.DAH, e.strich], [NOTE.STRAIGHT, e.straight]].map(([note, t]) => `<span data-lampe="${note}"><i></i>${t}</span>`).join('')}</div>`)}</div>
<section class="karte fest" data-prellen aria-label="${explain(T.prellen.titel, 'prellen')}">${bounces()}</section>`,
      profil: () => {
        draft = newDraft();
        return `<div class="karten">${card(e.profil, null, profileFields(draft) + row(e.sprache, 'language', Object.keys(LANGUAGES)))}${card(e.plan, null, planFields(draft))}</div>`;
      },
      darstellung: () => `<div class="karten">${card(T.darstellung, null, row(e.stil, 'style', ['topo', 'abendrot']) + row(e.farben, 'theme', ['hell', 'dunkel', 'system']) + row(e.geissen, 'goats', ['an', 'aus']))}</div>`,
      version: () => {
        loadSystem();
        return `<section class="karte fest"><h2>${explain(T.version.support, 'support')}</h2><p>${T.version.lead}</p><div class="knoepfe"><button class="btn voll" data-tu="supportKopieren">${T.version.kopieren}</button><button class="btn" data-tu="problemMelden">${T.version.melden}</button></div><p class="klein" role="status" data-kopiert></p><p class="mut klein">${T.version.privat}</p></section><div class="angabenkarten" data-version>${versionCards()}</div>`;
      },
    };
    return shell(`${pageTitle(e.titel, e.gruppen[group])}<div class="themen gruppen" role="group" aria-label="${e.auswahl}">${Object.entries(e.gruppen).map(([k, t]) => `<button data-gruppe="${k}" aria-pressed="${k === group}">${t}</button>`).join('')}</div>
${connection()}${infoPanel()}${groups[group]()}`);
  },
};

function label(key) {
  const e = T.einstellungen;
  const v = s[key];
  return {
    sidetone: () => v, callVolume: () => v,
    wpm: () => `${v} WPM`, keyWpm: () => `${v} WPM`, hz: () => `${v} Hz`, extraGap: () => (v ? e.punktlaengen(v) : e.keiner),
    repetitions: () => (v >= UNLIMITED.repetitions ? e.unendlich : v), wait: () => (v >= UNLIMITED.wait ? e.unendlich : e.sekunden(v)),
  }[key]();
}

function applyTheme() {
  const dark = s.theme === 'dunkel' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dunkel' : 'hell';
  document.documentElement.dataset.stil = s.style;
}

function render() {
  app.className = 'app' + (view === 'training' ? ' block training' : view === 'betrieb' ? ' block betrieb' : view === 'intro' ? ' block intro' : ['abschluss', 'spotting', 'auswertung'].includes(view) ? ' block' : view === 'profil' ? ' anfang' : '');
  startPage();
  app.innerHTML = views[view]();
  fillInfo(app);
  if (view === 'training') updateTraining();
  followDelay();
}

/** Besuchte Seiten für «Zurück», wie im Browser. Training, laufende Aktivierung, Auswertungen und Lernplan kommen nicht hinein. */
const trail = [];
const PAGES = ['start', 'bereit', 'block', 'keyer', 'activator', 'hilfe', 'einstellungen', 'intro'];

function go(next) {
  if (next !== view && PAGES.includes(view)) trail.push({ view, scroll: scrollY, station: intro.station, topic, group, groupBefore });
  if (trail.length > 50) trail.shift();
  if (trail.at(-1)?.view === next) trail.pop(); // nach Training oder Lernplan wieder auf derselben Seite
  show(next);
}

function back() {
  if (!trail.length || session || activator.running || question || scene || view === 'profil') return;
  if (['abschluss', 'auswertung'].includes(view)) return leaveEvaluation();
  const from = trail.pop();
  if (from.view === 'hilfe') topic = from.topic;
  if (from.view === 'einstellungen') ({ group, groupBefore } = from);
  show(from.view, from.scroll, from.station);
}

/** Von einer Auswertung zu «Training», als käme man nicht vom Modul, sondern von dort */
function leaveEvaluation() {
  const at = trail.findLastIndex((t) => t.view === 'bereit');
  if (at >= 0) trail.length = at;
  show('bereit');
}

/** Esc macht dasselbe wie der Knopf oben links. Vorher verstummt die Probe, dann gehen offene Info-Texte zu. */
function escape() {
  if (view === 'training') return askToEnd();
  if (view === 'betrieb') return activator.actions.aktBeenden();
  if (probing) return hush();
  const info = $('[data-info][aria-expanded=true]');
  if (info) info.click();
  else if (view === 'einstellungen') closeSettings(); else back();
}

/** Schliesst die Einstellungen und führt dorthin zurück, wo man vorher war */
function closeSettings() {
  document.activeElement?.blur(); // speichert ein Feld, in dem noch geschrieben wird
  if (trail.length) back(); else show('start');
}

/** Klick auf ein Symbol in der Seitenleiste: öffnet, wechselt die Ansicht oder schliesst wieder */
function toggleSettings(name, isOpen, choose) {
  if (view === 'einstellungen' && isOpen) closeSettings();
  else {
    choose();
    if (view === 'einstellungen') show(view); else go('einstellungen');
  }
  $(`.rail [data-tu=${name}]`)?.focus({ preventScroll: true });
}

function show(next, scroll = 0, station = 0) {
  closeInfo();
  view = next;
  render();
  if (view === 'intro' && station) intro.resume(station);
  scrollTo(0, scroll);
  if (view === 'block') $('[data-tu=los]').focus({ preventScroll: true });
  if (view !== 'keyer') { keyer = null; return; }
  keyer = new FreeKeyer({ wpm: s.keyWpm, extraGap: s.extraGap, text: keyed, onChange: showKeyed });
  showKeyed(keyed);
}

/** Getasteter Text auf der Seite «CW-Keyer». Er bleibt, bis er gelöscht oder die App beendet wird. */
let keyed = '';
function showKeyed(text) {
  keyed = text;
  const field = $('[data-freitext]');
  if (!field) return;
  field.innerHTML = `${text.trim() ? esc(text) : `<span class="mut leer">${T.keyer.leer}</span>`}<span class="cursor" aria-hidden="true"></span>`;
  field.parentElement.scrollTop = field.parentElement.scrollHeight;
}

// ---- Training ----

let probing = false; // «Probe hören» läuft
function hush() { probing = false; player.stop(); board.stop(); }

/**
 * Bandrauschen läuft im Block und während der Aktivierung durchgehend, auch beim Warten und Geben, nur nicht in der Pause.
 * Im Rufzeichen-Training bleibt der Seitenton stumm, solange das Rufzeichen läuft. Im Activator kommt er immer sofort.
 */
function updateSound() {
  const listening = session?.phase === 'hoeren' && !session.paused;
  device.mute(listening);
  sidetone.mute(listening);
  const training = !!session && session.phase !== 'bereit' && !session.paused;
  const on = (training && s.qrn === 'leicht') || (activator.active && store.activator.qrn === 'leicht');
  const viaBoard = useBoard();
  board.background(on && viaBoard);
  player.background(on && !viaBoard, s.hz);
}

async function startBlock() {
  await player.unlock();
  if (session) return;
  const calls = buildBlock(BLOCK_SIZE, s.source === 'logbuch' ? store.logbook : null);
  hush();
  // Alle Wiederholungen eines Rufzeichens kommen von derselben Taste
  let fixed, current;
  const how = () => {
    if (current !== session.index) { current = session.index; fixed = { ...conditions(), qrn: 'ohne' }; } // das Rauschen läuft durchgehend, siehe updateSound
    return fixed;
  };
  session = new Session({
    calls, clock, wpm: s.wpm, keyWpm: s.keyWpm, extraGap: s.extraGap, settle: 250,
    notes: s.notes === 'feld',
    maxRepetitions: s.repetitions >= UNLIMITED.repetitions ? Infinity : s.repetitions,
    wait: s.wait >= UNLIMITED.wait ? Infinity : s.wait * 1000,
    play(call, done) { hush(); (useBoard() ? board : player).play(call, how(), done); }, stop: hush,
    onChange: updateTraining,
    onEnd(r) {
      session = null;
      updateSound();
      if (!r.results.length) return trail.length ? back() : go('bereit');
      result = r;
      store.sessions.push({ date: new Date().toISOString(), wpm: s.wpm, qsb: s.qsb, qrm: s.qrm, qrn: s.qrn, points: r.points, rate: r.rate, duration: r.duration, complete: r.complete, results: r.results, open: r.open });
      save();
      go('abschluss');
      celebrate();
    },
  });
  noteStep = '';
  go('training');
  updateTraining();
  session.start();
  if (device.status !== 'verbunden') session.pause();
}

/** Fragt vor dem Beenden nach und pausiert dabei. Ist noch kein Rufzeichen beantwortet, endet der Block sofort. */
function askToEnd() {
  if (!session || closeEnding) return;
  if (!session.results.length) return session.end(false);
  const running = !session.paused;
  session.pause();
  const x = T.training;
  const done = (then) => () => { closeEnding(); closeEnding = null; then(); };
  closeEnding = openDialog({
    title: x.endeTitel, texts: [x.endeText(session.results.length, BLOCK_SIZE)], escape: 0,
    buttons: [{ text: x.weiterUeben, run: done(() => { if (running && device.status === 'verbunden') session.resume(); }) }, { text: x.auswerten, run: done(() => session.end(false)) }],
  });
}

/** Hält das Feld zum Aufschreiben mit dem Ablauf im Takt und gibt zurück, was darin steht */
let noteStep = '';
const noteText = (field) => field.value.replace(/\s/g, '').toUpperCase();

function updateNote() {
  const field = $('.mitschrift');
  if (!field) return '';
  const { index, repetition, phase, paused } = session;
  const now = [index, repetition, phase, paused].join();
  if (now !== noteStep) {
    if (!noteStep.startsWith(`${index},`)) field.value = '';
    if (paused) field.blur();
    else if (phase === 'hoeren') field.focus();
    noteStep = now;
  }
  return noteText(field);
}

/** Die letzte Fehlermeldung bleibt während der Wiederholung stehen, bis das erste Zeichen gegeben ist. */
let lasting = null;

function updateTraining() {
  updateSound();
  if (!session || view !== 'training') return;
  const x = T.training;
  const { phase, typed, repetition, maxRepetitions, results, points, paused, index, call } = session;
  const given = typed.map((c) => c.char).join('');
  const written = updateNote();
  let [title, hint] = {
    hoeren: [x.hoeren[0], session.missed ? x.nochmalsFalsch(session.missed) : repetition ? x.nochmals : session.notes ? x.mitschreiben : x.hoeren[1]],
    geben: [x.geben[0], session.ready || typed.length ? x.geben[1] : x.fertigSchreiben],
    richtig: [x.richtig, x.richtigText(session.lastPoints, repetition)],
    falsch: [x.falsch, session.reason === 'zeit' ? x.zuSpaet : session.reason === 'timing' ? x.timingFalsch(given, given === call) : session.unfinished ? x.abgebrochen(given) : !written ? x.falschText(given) : written === given ? x.falschGleich(given) : x.falschAnders(given, written)],
    loesung: [session.reason === 'uebersprungen' ? x.uebersprungen : x.nichtGeschafft, x.loesung(call)],
  }[phase] ?? ['', ''];
  const off = { knapp: 0, weit: 0, element: 0, unlesbar: 0 };
  for (const c of typed) if (c.timing !== 'gut') off[c.timing]++;
  let timing = phase === 'loesung' || !typed.length ? x.timingLeer : off.knapp + off.weit + off.element + off.unlesbar ? x.timing(off) : x.timingGut;
  let warning = phase === 'falsch' && session.reason === 'timing' ? x.gebertiming : '';
  const star = typed.find((c) => c.char === UNREADABLE);
  if (phase === 'falsch' && star && session.reason !== 'zeit') hint += ` ${x.stern(star.timing === 'knapp')}`;
  if (phase === 'falsch') lasting = { session, index, hint, timing, warning };
  else if (['hoeren', 'geben'].includes(phase) && repetition && !typed.length) {
    if (session.missed) hint = x.nochmalsFalsch(session.missed);
    else if (lasting?.session === session && lasting.index === index) ({ hint, timing, warning } = lasting);
  }
  if (paused) [title, hint] = [x.pausiert[0], device.status === 'verbunden' ? x.pausiert[1] : x.getrennt];

  const set = (selector, text) => { const el = $(selector); if (el.textContent !== text) el.textContent = text; };
  const head = $('.ph');
  head.dataset.p = paused ? '' : phase === 'loesung' && session.reason !== 'uebersprungen' ? 'fehler' : phase;
  // Hören und Geben zeigen ein Symbol. Nach der Eingabe bleibt die Morsetaste stehen, grün oder rot (Farbe über data-p).
  // Pause und Übersprungen zeigen den Text.
  const shown = head.dataset.p;
  const icon = SYMBOLE[['richtig', 'falsch', 'fehler'].includes(shown) ? 'geben' : shown] ?? '';
  if (head.textContent !== title || !head.querySelector('svg') !== !icon) {
    head.innerHTML = icon ? `${icon}<span class="nurlesen">${title}</span>` : esc(title);
    head.title = icon ? title : '';
  }
  set('.hinweis', hint);
  set('.fehlertext', paused ? '' : warning);
  // Beim Zuhören bleibt die Mitte leer, damit weder Zeichen noch Länge erkennbar sind.
  const letters = phase === 'loesung' ? [...call].map((char) => ({ char })) : phase === 'hoeren' ? [] : typed;
  $('.zeichen').style.setProperty('--len', Math.max(6, letters.length + 1));
  $('.zeichen').innerHTML = letters.map((c) => `<span><span>${esc(c.char)}</span><i data-t="${c.timing ?? ''}"></i></span>`).join('') + (phase === 'geben' && !paused ? '<span class="cursor" aria-hidden="true"></span>' : '');
  set('.timing', timing);
  set('.nr', x.fortschritt(index + 1, session.calls.length));
  set('.pkt', x.punkte(points));
  $('.stufen').innerHTML = profile(states(results, results.length === index));
  $('.reps').innerHTML = `<span>${x.wiederholungen(repetition, maxRepetitions)}</span>` + (Number.isFinite(maxRepetitions) ? Array.from({ length: maxRepetitions }, (_, i) => `<i data-an="${i < repetition ? 'ja' : 'nein'}"></i>`).join('') : '');
  set('[data-tu=pause] span', paused ? x.weiter : x.pause);
}

setInterval(() => { session?.poll(); keyer?.poll(performance.now()); activator.poll(); }, 10);

// ---- Profil und Lernplan ----

function newDraft() {
  return { name: '', call: '', goal: 'rufzeichen', from: s.wpm, to: Math.max(18, s.wpm), keyTo: Math.max(18, s.keyWpm), minutes: 90, ...store.profile };
}

function showStep(next) {
  step = next;
  closeInfo();
  render();
  scrollTo(0, 0);
  $('h1').focus();
}

/** Übernimmt den Entwurf. Ändert sich das Tempo zu Beginn, folgt «Tempo Hören» der passenden Etappe. */
function saveProfile() {
  const before = store.profile?.from;
  const profile = draft;
  store.profile = { ...profile, name: profile.name.trim(), call: profile.call.trim().toUpperCase() };
  if (before !== profile.from) s.wpm = position(store.profile, store.sessions).at;
  save();
}

/** Ende der Einrichtung beim ersten Start. Danach kommt einmal das Intro. */
function finishSetup() {
  saveProfile();
  s.keyWpm = s.wpm;
  save();
  configure();
  go('intro');
}

app.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.dataset.form !== 'profil') return activator.submit(e.target.dataset.form);
  if (step < 3) showStep(step + 1); else finishSetup();
});

function editPlan(el) {
  const key = el.dataset.plan;
  draft[key] = el.type === 'range' ? Number(el.value) : el.value;
  // In den Einstellungen gilt jede Eingabe sofort, Regler beim Loslassen (siehe change).
  if (el.type !== 'range') { if (view === 'einstellungen') saveProfile(); return; }
  if (key === 'from') draft.to = Math.max(draft.to, draft.from);
  if (key === 'to') draft.from = Math.min(draft.from, draft.to);
  for (const k of ['from', 'to', 'keyTo', 'minutes']) {
    $(`[data-plan="${k}"]`).value = draft[k];
    $(`[data-plan-wert="${k}"]`).textContent = planLabel(k, draft);
  }
  $('[data-plan-satz]').textContent = T.profil.plan(draft.to - draft.from, draft.from);
}

// ---- Bedienung ----

const actions = {
  ...activator.actions,
  ...intro.actions,
  koppeln(button) {
    s.coupled = !s.coupled;
    button.setAttribute('aria-pressed', s.coupled);
    if (s.coupled) setVolume('sidetone', Math.min(s.sidetone, s.callVolume)); else save();
  },
  menu(button) {
    const rail = $('.rail');
    const open = rail.dataset.menu !== 'auf';
    rail.dataset.menu = open ? 'auf' : 'zu';
    button.setAttribute('aria-expanded', open);
  },
  back,
  flashen(button) {
    if (!window.huelle?.flasher) { button.parentElement.nextElementSibling.textContent = T.anschluss[window.huelle ? 'nurVonHand' : 'ordnerApp']; return; }
    openFlasher({ box: ask, page: app, flasher: window.huelle.flasher, running: () => device.canMeasure, failed: logFlashError });
  },
  async interfaceOrdner(button) {
    const line = button.parentElement.nextElementSibling;
    const x = T.anschluss;
    const folder = await window.huelle?.interfaceOrdner?.();
    line.textContent = folder ? x.ordner(folder) : window.huelle ? x.ordnerFehler : x.ordnerApp;
  },
  async supportKopieren() {
    await loadSystem();
    const text = supportText(LANGUAGES.en, supportState());
    const ok = await (window.huelle?.kopieren ? window.huelle.kopieren(text) : navigator.clipboard.writeText(text).then(() => true)).catch(() => false);
    const line = $('[data-kopiert]');
    if (line) line.textContent = ok ? T.version.kopiert : T.version.kopierFehler;
  },
  problemMelden() { if (window.huelle?.problemMelden) window.huelle.problemMelden(); else window.open('https://github.com/Medi64/Dit2Summit/issues', '_blank', 'noopener'); },
  zahnrad: () => toggleSettings('zahnrad', !groupBefore, () => { group = groupBefore || group; groupBefore = ''; }),
  morsetaste: () => toggleSettings('morsetaste', group === 'taste', () => { groupBefore ||= group === 'taste' ? 'ton' : group; group = 'taste'; }),
  los: startBlock,
  beenden: askToEnd,
  zumTraining: leaveEvaluation,
  pause: () => { if (session?.paused) { if (device.status === 'verbunden') session.resume(); } else session?.pause(); },
  skip: () => session?.skip(),
  async probe() { await player.unlock(); hush(); probing = true; (useBoard() ? board : player).play(T.einstellungen.probeRuf(store.profile.call), conditions(), () => { probing = false; }); },
  zurueck: () => showStep(step - 1),
  empfehlung() {
    const { wpm, qsb, qrm } = recommend(store.sessions, store.profile.to);
    Object.assign(s, { wpm }, qsb && { qsb, qrm });
    save();
    configure();
    go('block');
  },
  keyerLeer: () => keyer?.clear(),
  prellenNeu() { store.bounces = empty(); save(); showBounces(); },
  logbuch: () => $('input[type=file]').click(),
  logbuchWeg() {
    const e = T.einstellungen;
    const close = openDialog({
      title: e.logbuchFrage, texts: [e.logbuchFolgen[0](store.logbook.length), e.logbuchFolgen[1]], escape: 0,
      buttons: [{ text: e.behalten, main: true, run: () => close() }, {
        text: e.loeschen,
        run() { close(); store.logbook = []; logbookError = false; save(); render(); $('[data-tu=logbuch]').focus(); },
      }],
    });
  },
};

app.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('info' in b.dataset) return toggleInfo(app);
  if (b.dataset.gruppe) {
    hush(); // die Probe verstummt beim Wechsel
    group = b.dataset.gruppe;
    closeInfo();
    groupBefore = '';
    if (!b.dataset.zu) { render(); $(`.gruppen [data-gruppe="${group}"]`).focus(); return; }
  }
  if (b.dataset.zu) {
    if (b.dataset.hilfe) topic = b.dataset.hilfe;
    go(b.dataset.zu);
    if (b.dataset.ziel) $(`[data-${b.dataset.ziel}]`)?.scrollIntoView({ block: b.dataset.hilfe ? 'start' : 'center' });
    return;
  }
  if (b.dataset.tu) return actions[b.dataset.tu](b);
  if (b.dataset.messwert) { measure = b.dataset.messwert; render(); $(`[data-messwert="${measure}"]`).focus({ preventScroll: true }); return; }
  if (b.dataset.thema) { topic = b.dataset.thema; render(); $(`[data-thema="${topic}"]`).focus(); return; }
  if (b.dataset.akt) {
    const { akt, wert } = b.dataset;
    activator.choose(akt, wert);
    render();
    $(`[data-akt="${akt}"][data-wert="${wert}"]`).focus();
    return;
  }
  if (b.dataset.setze) {
    const { setze: key, wert } = b.dataset;
    s[key] = key === 'swap' ? wert === 'true' : wert;
    save();
    if (key === 'language') setLanguage(wert);
    applyTheme();
    configure();
    render();
    // Vor dem Block geht der Fokus nach einem Klick mit der Maus zurück auf «Los geht’s!», damit Enter startet
    if (view === 'block' && e.detail) $('[data-tu=los]').focus({ preventScroll: true });
    else $(`[data-setze="${key}"][data-wert="${wert}"]`).focus();
  }
});

app.addEventListener('change', (e) => {
  if (view !== 'einstellungen' || !e.target.dataset.plan) return;
  saveProfile();
  if (e.target.dataset.plan === 'call') e.target.value = store.profile.call;
});

app.addEventListener('input', (e) => {
  if (e.target.dataset.plan) return editPlan(e.target);
  if ('suche' in e.target.dataset) { $('[data-kuerzel]').innerHTML = codes(e.target.value); return; }
  if (e.target.matches('.mitschrift')) return session?.writing(noteText(e.target));
  if (e.target.dataset.aktfeld || e.target.closest('.log')) return activator.input(e.target);
  const key = e.target.dataset.regler;
  if (!key) return;
  if (['sidetone', 'callVolume'].includes(key)) return setVolume(key, Number(e.target.value));
  s[key] = Number(e.target.value);
  $(`[data-anzeige="${key}"]`).textContent = label(key);
  save();
  if (['keyWpm', 'hz'].includes(key)) configure();
  if (key === 'keyWpm' && keyer) {
    keyer.setWpm(s.keyWpm);
    $('[data-bedingungen]').textContent = T.keyer.bedingungen(s, T.werte[s.key]);
  }
});

// Nach dem Schieben mit der Maus geht der Fokus zurück, zum Beispiel ins Eingabefeld. So lässt sich gleich weiterschreiben.
app.addEventListener('pointerdown', (e) => {
  const slid = e.target.closest('.pegel input, .pegel .kette');
  if (!slid) return;
  const before = document.activeElement;
  addEventListener('pointerup', () => setTimeout(() => {
    if (document.activeElement !== slid) return;
    if (before !== slid && before?.isConnected && before !== document.body) before.focus(); else slid.blur();
  }), { once: true });
}, true);

app.addEventListener('change', async (e) => {
  if (e.target.type !== 'file' || !e.target.files[0]) return;
  const calls = parseAdif(await e.target.files[0].text());
  logbookError = !calls.length;
  if (calls.length) { store.logbook = calls; save(); }
  render();
});

// Zurück auch mit Cmd+Pfeil links (Windows, Linux: Alt+Pfeil links) und der Zurück-Taste der Maus
addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' || !(e.metaKey || e.altKey) || e.target.matches?.('input:not([type=range])')) return;
  e.preventDefault();
  back();
});
addEventListener('mouseup', (e) => { if (e.button === 3) { e.preventDefault(); back(); } });

addEventListener('keydown', (e) => {
  if (!session || app.inert || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (e.target.matches?.('.mitschrift')) {
    if (e.key === 'Enter') { e.target.blur(); session.noted(); }
    return;
  }
  if (e.key === 'ArrowRight' && e.target.matches?.('input[type=range]')) return; // verstellt die Lautstärke
  const action = { p: 'pause', P: 'pause', ArrowRight: 'skip' }[e.key];
  if (action) { e.preventDefault(); actions[action](); }
});

// Enter startet den Block auch, wenn zuletzt ein Regler verschoben wurde
addEventListener('keydown', (e) => {
  if (view !== 'block' || e.key !== 'Enter' || app.inert || e.repeat || !e.target.matches?.('input[type=range]')) return;
  e.preventDefault();
  $('[data-tu=los]').click();
});

addEventListener('keydown', (e) => {
  if (view !== 'intro' || scene || question || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (intro.key(e.key)) e.preventDefault();
});

addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || ['intro', 'profil'].includes(view) || app.inert || scene || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  e.preventDefault();
  escape();
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ---- Szenen mit den Berggeissen: Startbild und nach dem Training ----

function showScene(name, data) {
  app.inert = true;
  scene = playScene(name, { T, player, data }, () => { scene = null; app.inert = false; });
}

/** Nach einem geschafften Block oder einer geschafften Aktivierung */
function celebrate() {
  const name = s.goats === 'an' && celebration(store.sessions);
  if (name) showScene(name, { ...store.sessions.at(-1), minutes: practisedToday(store.sessions) });
}

applyTheme();
render();
showScene(OPENING[store.starts % OPENING.length]);
store.starts++;
save();
configure();
device.connect();
// Beim Beenden kommt nach «pagehide» noch «visibilitychange». Danach darf kein Lebenszeichen mehr hinaus, sonst bliebe die Status-LED an.
let ended = false;
const alive = () => { if (!ended) device.alive(); };
setInterval(alive, 1000);
document.addEventListener('visibilitychange', alive);
addEventListener('pageshow', () => { ended = false; }); // im Browser mit «Zurück» wieder da
addEventListener('pagehide', () => { ended = true; device.configure(s); device.mute(false); device.alive(0); }); // Ohne die App macht das Interface den Seitenton wieder selbst.
