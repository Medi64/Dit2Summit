// SOTA/POTA-Activator. Der Benutzer aktiviert, die Software spielt die Chaser.
// Ein Chaser nach dem anderen oder ein Pile-up, auf Wunsch mit S2S oder P2P.
import { FreeKeyer } from './keyer.js';
import { generateCallsign } from './callsigns.js';
import { isSendable } from './morse.js';
import { score } from './scoring.js';
import { firstName, morseName } from './vornamen.js';
import { plainReference, referenceFor, spokenReference } from './referenzen.js';

export const KIND = { SOTA: 'S2S', POTA: 'P2P' };
export const GOAL = { SOTA: 4, POTA: 10 };
export const SUCCESS_POINTS = 100;
export const NAME_POINTS = 10; // für den richtig getasteten Namen des Chasers, einmal pro QSO und bei jedem Tempo
export const SWING = 0.12;   // Unregelmässigkeit eines Chasers mit Straight Key
const TX_HANG = 1.6; // TX erlischt nach so vielen erkannten Wortabständen (5 Punktlängen), also nach 8 Punktlängen. Ein normaler Wortabstand hat 7.
const SETTLE = 250;   // ms Ruhe nach einem Chaser, bevor die Eingabe zählt
const NUDGE = 10000;  // Antwortet der Benutzer nicht, ruft der Chaser nach dieser Zeit nochmals
const PATIENCE = 3;   // so oft, danach gibt er auf
const CROWD = { 2: [2, 2], 4: [4, 4], chaos: [6, 10] }; // so viele rufen im Pile-up
const NEXT = 8000;    // Ruhe nach dem Loggen, bis der nächste Chaser von sich aus ruft

// ---- Referenz und Rufzeichen ----

/** Prüft nur das Format. Statt des Bindestrichs geht auch ein Leerschlag. */
export function parseReference(text) {
  const ref = text.trim().toUpperCase().replace(/\s*[-\s]\s*(?=\d+$)/, '-');
  if (/^[A-Z0-9]{1,4}\/[A-Z]{2}-\d{3}$/.test(ref)) return { program: 'SOTA', ref };
  if (/^[A-Z]{2}-\d{4,5}$/.test(ref)) return { program: 'POTA', ref };
  return null;
}

/** Rufzeichen während der Aktivierung, leer, wenn im Profil keines oder das Präfix ungültig ist */
export function activatorCall(home, { portable, abroad, prefix }) {
  const call = (home ?? '').trim().toUpperCase().replace(/\/P$/, '');
  if (!/^[A-Z0-9/]{3,}$/.test(call) || !isSendable(call)) return '';
  const abroadPrefix = prefix.trim().toUpperCase().replace(/\/$/, '');
  if (abroad && !/^[A-Z0-9]{1,4}$/.test(abroadPrefix)) return '';
  return `${abroad ? `${abroadPrefix}/` : ''}${call}${portable ? '/P' : ''}`;
}

/** 5NN und 599 sind dasselbe */
export const plainReport = (text) => text.trim().toUpperCase().replace(/^ENN$/, '5NN').replace(/N/g, '9');

// ---- Was hat der Benutzer gegeben? ----

/** Muster für ein Rufzeichen, auch mit falsch gesetzten Abständen dazwischen */
const loose = (call) => new RegExp([...call].map((c) => c.replace(/[/?*+]/, '\\$&')).join('\\s*'), 'g');
/** Rufzeichen einer Gegenstation. Fehlt nur das /P, versteht sie es trotzdem. */
const looseCall = (call) => new RegExp(call.endsWith('/P') ? `${loose(call.slice(0, -2)).source}(?:\\s*\\/\\s*P)?` : loose(call).source, 'g');
/** Referenz mit beliebigen Abständen, auch mit T für 0 und N für 9 */
const looseRef = (ref) => new RegExp([...ref.replace('-', '')].map((c) => ({ 0: '[0T]', 9: '[9N]', '/': '\\/' })[c] ?? c).join('\\s*'), 'g');
const ANY_REF = /[A-Z0-9]{1,4}\s*\/\s*[A-Z]{2}\s*\d{3}(?!\d)/g;
const NAMED_REF = /\bREF\s*(?:[A-Z]{2}\s*\d{4,5}(?!\d)\s*)+/g;
const REPORT = /[1-5][1-9N]{2}/g;
const CALL = /^(?!S2S$|P2P$)(?=\d?[A-Z])(?:[A-Z0-9]{1,4}\/)?[A-Z0-9]{1,2}\d[A-Z]{1,4}(?:\/[A-Z0-9]{1,4})?$/;
const FILLER = /^(?:GA|GM|GE|GD|UR|RST|RR|R|DE|BK|K|TU|TNX|FB|ES|PSE|OM|DR|HI|IS|EE|E|HW|QSL|CFM|OK|S2S|P2P|REF|MY|NR)*$/;
const ONLY_REPORT = /^(?:GA|GM|GE|GD|UR|RST|RR|R|DE|BK|K|TU|TNX|FB|ES|PSE|OM|DR|HI|IS|EE|E|HW|QSL|CFM|OK|S2S|P2P|REF|MY|NR)*(?:[1-5][1-9N]{2})+(?:GA|GM|GE|GD|UR|RST|RR|R|DE|BK|K|TU|TNX|FB|ES|PSE|OM|DR|HI|IS|EE|E|HW|QSL|CFM|OK|S2S|P2P|REF|MY|NR)*$/;

/**
 * Erkennt die Schlüsselteile in beliebiger Reihenfolge, Grussformeln und Füllwörter sind freiwillig.
 * @param {string} own Rufzeichen des Benutzers
 * @param {string} [chaser] Rufzeichen des Chasers, der gerade ruft
 * @param {string} [name] sein Vorname, wenn die App ihn anzeigt
 * @param {{own: string, chaser?: string}} [refs] Referenzen, wenn S2S oder P2P möglich ist
 */
export function understand(text, own, chaser = '', name = '', refs = null) {
  // Das eigene Rufzeichen gilt auch ohne /P
  let start = text.toUpperCase();
  const refGiven = !!refs && looseRef(refs.own).test(start);
  if (refs) {
    // Referenzen zuerst weg, ihre Nummern sehen sonst wie ein Rapport aus.
    for (const ref of [refs.own, refs.chaser]) if (ref) start = start.replace(looseRef(ref), ' ');
    start = start.replace(ANY_REF, ' ').replace(NAMED_REF, ' REF ');
  }
  let rest = start.replace(loose(own), ' ').replace(loose(own.replace(/\/P$/, '')), ' ');
  const ownHeard = rest !== start;
  const before = rest;
  if (chaser) rest = rest.replace(looseCall(chaser), ' ');
  const called = rest !== before;
  const unnamed = rest;
  if (name) rest = rest.replace(loose(morseName(name)), ' ');
  const named = rest !== unnamed;
  const all = rest;
  // Ein fremdes Rufzeichen wie S52NNN enthält zufällig einen Rapport (52N). Es zählt nur als Rufzeichen.
  let otherCall = false;
  rest = rest.replace(/\S+/g, (w) => {
    if (!(CALL.test(w) || /^[1-5][1-9]N[A-Z]{1,3}$/.test(w)) || ONLY_REPORT.test(w)) return w;
    otherCall = true;
    return ' '.repeat(w.length);
  });
  let first = rest.replace(/\bENN\b/g, '5NN').search(REPORT);
  let reports = rest.replace(/\bENN\b/g, '5NN').match(REPORT);
  if (!reports) {
    // Mit zu grossen Abständen gegeben, zum Beispiel «55 9» oder «5 N N»
    const spaced = rest.replace(/\b(73|72|44|88)\b/g, ' ').match(/(?<![A-Z0-9])[1-5]\s*[1-9N]\s*[1-9N](?![A-Z0-9])/g);
    if (spaced) {
      first = all.indexOf(spaced[0]);
      reports = spaced.map((r) => r.replace(/\s/g, ''));
      for (const r of spaced) rest = rest.replace(r, ' ');
    }
  }
  const words = rest.replace(REPORT, ' ').split(/\s+/).filter(Boolean);
  const has = (...list) => words.some((w) => list.includes(w));
  const joined = words.join(' ');
  // Was vor dem Rapport steht und keine Grussformel ist, sollte ein Rufzeichen sein. So fällt auch ein verstümmeltes auf.
  const opening = (reports ? all.slice(0, first) : '').split(/\s+/);
  const lead = opening.filter((w) => !FILLER.test(w)).join('');
  // «QRZ?» ruft die Nächsten, es ist keine Rückfrage.
  const again = (t) => /\?/.test(t.replace(/QRZ\s*\?/g, ' ')) || /\bAGN\b|AGN$/.test(t);
  return {
    called, ownHeard, named, refGiven,
    confirm: words.some((w) => /^(?:BK)?R{1,3}(?:BK|TU|K|E|S2S|P2P|73)*$/.test(w)) || /CFM(?!\s*\?)|QSL(?!\s*\?)/.test(joined),
    wantsRef: /REF\s*(?:\?|AGN)/.test(joined),
    wantsNumber: /\bNR\s*(?:\?|AGN)/.test(joined),
    wantsPortable: /(?:S\s*2\s*S|P\s*2\s*P)\s*\?/.test(joined),
    report: reports ? plainReport(reports.at(-1)) : null,
    strange: (lead.length >= 3 || /\d/.test(lead)) && !FILLER.test(opening.join('')),
    otherCall: otherCall || words.some((w) => CALL.test(w)),
    query: again(joined),
    counts: again(joined.replace(/(S\s*2\s*S|P\s*2\s*P)\s*\?/g, ' ').trim()), // «S2S?» und «P2P?» kosten keine Punkte
    qrs: /QRS/.test(joined),
    qrt: /QRT/.test(joined),
    cq: words.some((w) => /^(CQ)+/.test(w)) || /QRZ/.test(joined),
    bye: has('R', 'RR', 'E', 'EE', 'SK', 'GL', 'CU', 'OK') || /TU|TNX|73|44|CFM|QSL|EE/.test(joined),
    empty: !words.length,
  };
}

/** Buchstabenfolgen aus Anfragen wie «DL1?», «?XYZ» oder «DL?YZ», ohne Füllwörter und Rapport. Leer bei «?» oder CQ. */
export function pieces(text, own, ref = '') {
  const rest = (ref ? text.toUpperCase().replace(looseRef(ref), ' ') : text.toUpperCase()).replace(loose(own), ' ').replace(loose(own.replace(/\/P$/, '')), ' ');
  if (/QRZ|\bCQ/.test(rest)) return [];
  const words = rest.split(/\s+/).filter((w) => {
    const bare = w.replace(/\?/g, '');
    if (!bare || /^(AGN|PSE|CALL|QRS|QRL|S2S|P2P|REF|NR|MY|SOTA|POTA|BK|K)$/.test(bare)) return w.includes('?') && !bare;
    if (/^[1-5][1-9N]{2}([1-5][1-9N]{2})*(BK|K)?$/.test(bare)) return false;
    return w.includes('?') || !FILLER.test(bare);
  });
  return words.join('').split('?').filter(Boolean);
}

/** Endet der Durchgang mit einer Übergabe? Dann antwortet der Chaser schneller. */
const handover = (text) => /(?:\bK|\bKN|BK|EE|E E|\?|AGN|QRT|QRS|SK)$/.test(text.trim());

// ---- Ablauf ----

/**
 * Eine Aktivierung. Kennt weder Bildschirm noch Tonausgabe:
 *   play(text, { wpm, hz, swing }, done) gibt einen Chaser aus und ruft done am Ende auf, stop() bricht ab.
 *   how.slow ist ein Teil des Texts, der langsamer kommt.
 *   Im Pile-up ist text eine Liste von Chasern { text, wpm, hz, swing, slow, level, delay }.
 * ref ist die eigene Referenz, program SOTA oder POTA. Mit s2s kommt rund jeder fünfte Chaser selbst von einem Gipfel oder Park.
 * pileup: 'kein', '2', '4' oder 'chaos'. crowd sind die Chaser, die noch auf ihr QSO warten.
 *   clock liefert now(), after(ms, fn) und cancel(id). poll() regelmässig aufrufen.
 * stage: 'frei' (niemand ruft), 'gerufen' (ein Chaser wartet auf Rufzeichen und Rapport),
 *   'rapport' (er hat seinen Rapport gegeben und wartet auf die Bestätigung), 'ende'
 * phase: 'hoeren', solange ein Chaser gibt, sonst 'geben'
 * band: 'tx', solange der Benutzer gibt (auch zwischen Zeichen und Wörtern), 'rx', solange ein Chaser gibt, sonst 'still'
 */
export class Activation {
  constructor({ own, wpm, keyWpm = wpm, hz, extraGap = 0, chaserKey = 'gemischt', names = false, userName = '', pileup = 'kein', s2s = false, program = 'SOTA', ref = '', play, stop, clock, hour = new Date().getHours(), random = Math.random, onChange = () => {}, onQrt = () => {} }) {
    Object.assign(this, { own, wpm, hz, chaserKey, names, userName: morseName(userName), pileup, s2s: s2s && !!ref, program, ref, play, stop, clock, hour, random, onChange, onQrt });
    this.keyer = new FreeKeyer({ wpm: keyWpm, extraGap, onChange: () => this.onChange(this) });
    this.stage = 'frei';
    this.hearing = false;
    this.calling = false;   // Es ruft das Pile-up, nicht ein einzelner Chaser
    this.paused = false;
    this.qsos = []; // { call, name, given, received, queries }: given vom Benutzer, received vom Chaser
    this.logged = 0;
    this.crowd = [];
    this.queries = 0;       // Rückfragen ans ganze Pile-up, sie zählen beim nächsten QSO
    this.nobody = false;    // Auf die letzte Anfrage passt kein Chaser
    this.chaser = null;     // portable: { ref, announced }, wenn er selbst aktiviert
    this.deck = [];         // Reihenfolge von normalen Chasern und S2S
    this.fresh = false;     // Der angezeigte Text ist noch nicht beantwortet
    this.keyDown = false;
    this.lastKey = null;
    this.keyedAt = null;    // Letzter Tastendruck des laufenden Durchgangs, nur für band
    this.quietSince = clock.now();
    this.nudges = 0;
    this.gaveUp = false;
    this.unheard = false;   // Auf den letzten Ruf hat niemand geantwortet
    this.noReport = false;  // Der Chaser hat nach dem Rapport gefragt
    this.timer = null;
    this.playId = 0;
    this.activeMs = 0;
    this.activeSince = clock.now();
  }

  get phase() { return this.hearing ? 'hoeren' : 'geben'; }
  get band() {
    if (this.paused || this.stage === 'ende') return 'still';
    const sending = this.keyDown || (this.keyedAt !== null && this.clock.now() - this.keyedAt < this.keyer.decoder.wordGap() * TX_HANG);
    return sending ? 'tx' : this.hearing ? 'rx' : 'still';
  }
  get text() { return this.keyer.text; }
  get greeting() { return this.hour < 11 ? 'GM' : this.hour < 18 ? 'GA' : 'GE'; }
  get waiting() { return this.timer !== null; }
  get duration() { return this.activeMs + (this.activeSince === null ? 0 : this.clock.now() - this.activeSince); }

  get kind() { return KIND[this.program]; }

  pick(list) { return list[Math.floor(this.random() * list.length)]; }

  later(ms, fn) {
    this.cancel();
    this.timer = this.clock.after(ms, () => { this.timer = null; fn(); });
  }

  cancel() { this.clock.cancel(this.timer); this.timer = null; }

  // -- Eingaben des Benutzers --

  key(note, on, t) {
    this.keyDown = on;
    this.quietSince = this.clock.now();
    if (this.paused || this.stage === 'ende') return;
    this.keyedAt = this.quietSince;
    // Ein rufendes Pile-up verstummt, sobald der Benutzer gibt. Ein einzelner Chaser gibt zu Ende, erst dann zählt die Eingabe.
    if (on && this.hearing && this.calling) {
      this.playId++;
      this.stop();
      this.hearing = false;
    }
    if (on) {
      if (!this.hearing) this.cancel(); // Wer weitergibt, bevor der Chaser antwortet, ist noch nicht fertig.
      if (!this.fresh) { this.keyer.clear(); this.fresh = true; }
      this.nudges = 0;
      this.gaveUp = false;
    } else this.lastKey = t;
    this.keyer.key(note, on, t);
    this.onChange(this);
  }

  /** Schreiben im Log. Solange ruft niemand von sich aus. */
  typing() { this.quietSince = this.clock.now(); }

  saved(count) { this.logged = count; this.typing(); }

  poll() {
    if (this.paused || this.stage === 'ende') return;
    const now = this.clock.now();
    if (this.keyedAt !== null && this.band !== 'tx') { this.keyedAt = null; this.onChange(this); } // TX erlischt
    if (this.hearing && this.fresh) this.keyer.poll(now);
    if (this.hearing || this.keyDown) return;
    if (this.fresh) {
      this.keyer.poll(now);
      if (this.timer !== null || this.lastKey === null || !this.text.trim()) return;
      const pause = now - this.lastKey - this.keyer.decoder.wordGap();
      // Ein Rufzeichen auf K oder BK ist noch keine Übergabe
      const said = [this.chaser, ...this.crowd].reduce((t, c) => (c ? t.replace(looseCall(c.call), '') : t), this.text);
      if (pause >= (handover(said) ? 500 : 1800)) this.answer();
      return;
    }
    if (this.timer !== null) return;
    const quiet = now - this.quietSince;
    if (this.stage === 'gerufen' && quiet >= NUDGE) {
      if (this.nudges++ < PATIENCE) return this.chaser ? this.send(this.waitsForRef ? 'REF? BK' : this.callOf(this.chaser)) : this.callUp(this.crowd);
      this.gaveUp = true;
      if (this.chaser) this.qsos.pop(); else this.crowd = [];
      this.free();
    } else if (this.stage !== 'gerufen' && this.qsos.length && this.logged >= this.qsos.length && quiet >= NEXT) {
      // Der Eintrag ins Log schliesst das QSO auch ohne «TU 73» ab.
      this.free();
      this.next();
    }
  }

  // -- Chaser --

  /** Der Benutzer ist fertig. Die Antwort kommt nach kurzer Zeit, auf ein CQ nach wenigen Sekunden. */
  answer() {
    const { text } = this;
    const target = this.addressed(text);
    const heard = understand(text, this.own, target?.call, target?.name, this.s2s ? { own: this.ref, chaser: target?.portable?.ref } : null);
    const cq = this.stage === 'frei' || (this.stage === 'rapport' && heard.cq);
    this.later(heard.qrt ? 0 : cq ? 1200 + 2300 * this.random() : 200 + 500 * this.random(), () => {
      this.fresh = false;
      this.quietSince = this.clock.now();
      const greeted = () => { if (heard.named && target === this.chaser) this.qsos.at(-1).named = true; };
      if (heard.qrt) { greeted(); return this.finish(); }
      this.noReport = false;
      this.nobody = false;
      if (target !== this.chaser) {
        if (this.stage === 'rapport') this.free(); else this.unselect();
        this.select(target);
      }
      greeted();
      if (!this.crowd.length || this.stage !== 'gerufen' || !this.pile(heard, text, target)) this[this.stage](heard);
      this.onChange(this);
    });
    this.onChange(this);
  }

  frei(heard) { if (this.s2s && heard.wantsPortable) this.nextPortable(); else if (heard.cq || heard.ownHeard) this.next(); else this.unheard = heard.empty ? false : !heard.bye; }

  // -- Pile-up --

  /** Chaser, dessen ganzes Rufzeichen vorkommt, sonst der bisherige */
  addressed(text) {
    if (this.stage !== 'gerufen' && this.stage !== 'rapport') return this.chaser;
    if (this.chaser && looseCall(this.chaser.call).test(text)) return this.chaser;
    return this.crowd.find((c) => looseCall(c.call).test(text)) ?? this.chaser;
  }

  select(chaser) {
    this.chaser = chaser;
    this.stage = 'gerufen';
    this.qsos.push({ call: chaser.call, name: chaser.name, ref: chaser.portable?.ref ?? null, given: null, received: null, queries: this.queries });
    this.queries = 0;
  }

  unselect() {
    if (!this.chaser) return;
    this.queries = this.qsos.pop().queries;
    this.chaser = null;
  }

  /** Antwort ans Pile-up ohne ganzes Rufzeichen. false: Der ausgewählte Chaser antwortet wie sonst. */
  pile(heard, text, target) {
    if (target && heard.called) return false;
    const parts = pieces(text, this.own, this.s2s ? this.ref : '');
    const portable = this.s2s && heard.wantsPortable;
    if (this.chaser && !parts.length && !heard.cq && !(portable && !this.chaser.portable)) return false;
    if (heard.cq) this.gather();
    let wanted = portable ? this.askPortable() : this.crowd;
    if (parts.length) {
      const pattern = new RegExp(parts.map((p) => p.replace(/[/*+]/g, '\\$&')).join('.*'));
      wanted = this.crowd.filter((c) => pattern.test(c.call));
      if (wanted.length && this.chaser && wanted.includes(this.chaser)) return false;
      const whole = parts.join('');
      if (!wanted.length && whole.length >= 4) {
        // Fast richtig: Es wiederholt nur, wer am nächsten liegt.
        const off = this.crowd.map((c) => distance(c.call, whole));
        const least = Math.min(...off);
        if (least <= 2) wanted = this.crowd.filter((_, i) => off[i] === least);
      }
    }
    this.unselect();
    if (heard.counts) this.queries++;
    if (heard.qrs) for (const c of wanted) c.wpm = Math.max(5, c.wpm - 3);
    if (!wanted.length) { this.nobody = portable ? 's2s' : true; return true; }
    if (wanted.length === 1) this.select(wanted[0]);
    // Wer die Regeln verletzt, ruft manchmal auch, wenn er nicht gemeint ist.
    this.callUp(portable ? wanted : parts.length ? [...wanted, ...this.crowd.filter((c) => c.rude && !wanted.includes(c) && this.random() < 0.5).slice(0, 1)] : this.crowd);
    return true;
  }

  /** «S2S?» oder «P2P?» ans Pile-up: Es rufen nur, die selbst aktivieren, und sie sagen es jetzt an. */
  askPortable() {
    const wanted = this.crowd.filter((c) => c.portable);
    for (const c of wanted) c.portable.announced = true;
    return wanted;
  }

  /** «QRZ S2S?», wenn gerade niemand ruft. Nicht immer ist jemand da. */
  nextPortable() {
    let wanted;
    if (this.pileup === 'kein') wanted = this.random() < 0.5 ? [this.newChaser(true)] : [];
    else { this.gather(); wanted = this.askPortable(); }
    if (!wanted.length) { this.nobody = 's2s'; return; }
    this.stage = 'gerufen';
    this.nudges = 0;
    this.gaveUp = this.unheard = false;
    if (wanted.length === 1) this.select(wanted[0]);
    if (this.pileup === 'kein') this.send(this.callOf(this.chaser)); else this.callUp(wanted);
  }

  /** So ruft ein Chaser. Im dichten Pile-up sagt er S2S manchmal erst nach dem Rapport an. */
  callOf(chaser) { return chaser.portable?.announced ? `${chaser.call} ${this.kind}` : chaser.call; }

  /** Füllt das Pile-up auf */
  gather() {
    const [least, most] = CROWD[this.pileup];
    const size = least + Math.floor(this.random() * (most - least + 1));
    while (this.crowd.length < size) this.crowd.push(this.newChaser());
    if (this.pileup === 'chaos' && !this.crowd.some((c) => c.rude)) this.makeRude(this.pick(this.crowd.filter((c) => !c.portable)));
  }

  makeRude(chaser) { chaser.rude = true; chaser.wpm = this.wpm + 1 + Math.floor(this.random() * 5); }

  /** Mehrere rufen, in zufälliger Reihenfolge */
  callUp(chasers) {
    const order = chasers.map((c) => [this.random(), c]).sort((a, b) => a[0] - b[0]);
    this.transmit(order.map(([, c]) => ({ chaser: c, text: c.rude && this.random() < 0.4 ? `${c.call} ${c.call}` : this.callOf(c) })), undefined, true);
  }

  /** Vorname zu einem Rufzeichen, das in dieser Aktivierung gerufen hat */
  nameOf(call) { return [...this.qsos, ...this.crowd].find((c) => c.call === call)?.name ?? ''; }

  // -- QSO --

  /** Er hat Rapport und Rufzeichen und wartet nur noch auf die eigene Referenz des Benutzers. */
  get waitsForRef() { return this.stage === 'gerufen' && !!this.chaser?.refAsks && !!this.qsos.at(-1).given; }

  gerufen(heard) {
    const { chaser } = this;
    const { portable } = chaser;
    const qso = this.qsos.at(-1);
    if (heard.qrs) return this.slower();
    if (heard.refGiven) chaser.hasRef = true;
    if (this.waitsForRef) {
      if (heard.report) qso.given = heard.report;
      if (heard.counts) { qso.queries++; return this.send('REF? BK'); }
      if (!chaser.hasRef && chaser.refAsks < 2) { chaser.refAsks++; return this.send('REF? BK'); }
      return this.answerPortable(heard);
    }
    if (heard.report) {
      if (heard.counts) qso.queries++;
      // Bei falschem oder unvollständigem Rufzeichen wiederholt der Chaser seines und wartet auf das richtige.
      if (!heard.called && (heard.counts || heard.otherCall || (heard.strange && !chaser.asked))) return this.send(this.callOf(chaser));
      qso.given = heard.report;
      if (portable?.announced && !chaser.hasRef && !chaser.refAsks) { chaser.refAsks = 1; return this.send('R REF? BK'); }
      if (portable) return this.answerPortable(heard);
      this.stage = 'rapport';
      // Mit Namen begrüsst, grüsst er mit dem Namen aus dem Profil zurück.
      const reply = heard.named ? `R ${this.userName ? `${this.greeting} ${this.userName}` : 'TNX'} UR ${chaser.report} ${chaser.report} BK` : chaser.reply;
      const rude = this.crowd.find((c) => c.rude && c !== chaser && this.random() < 0.3);
      return this.send(`${heard.counts ? `${chaser.call} ` : ''}${reply}`, undefined, rude);
    }
    if (heard.query) { if (heard.counts) qso.queries++; return this.send(this.callOf(chaser)); }
    if (heard.called) {
      // Das Rufzeichen stimmt, der Rapport fehlt. Der Chaser fragt einmal danach, dann macht er weiter.
      if (!chaser.asked) { chaser.asked = this.noReport = true; return this.send('R RST? BK'); }
      if (portable) return this.answerPortable(heard);
      this.stage = 'rapport';
      return this.send(chaser.reply);
    }
    this.send(this.callOf(chaser));
  }

  /** Rapport und Referenz einer Station, die selbst aktiviert */
  answerPortable(heard) {
    const { report, portable } = this.chaser;
    const ref = spokenReference(portable.ref);
    this.stage = 'rapport';
    const hello = heard.named ? `R ${this.userName ? `${this.greeting} ${this.userName}` : 'TNX'} UR ${report} ${report}` : portable.announced ? `BK R TU ${report} ${report}` : `R ${report} ${this.kind}`;
    this.send(`${hello} REF ${ref} ${ref} BK`);
  }

  /** Fehlt beim S2S noch die eigene Referenz oder die Bestätigung, fragt er danach, höchstens zweimal und einmal. */
  missing(heard) {
    const { chaser } = this;
    if (heard.refGiven) chaser.hasRef = true;
    if (heard.confirm) chaser.confirmed = true;
    if (!chaser.hasRef && (chaser.refAsks ?? 0) < 2) { chaser.refAsks = (chaser.refAsks ?? 0) + 1; return 'REF? BK'; }
    if (!chaser.confirmed && !chaser.cfmAsked) { chaser.cfmAsked = true; return 'CFM? BK'; }
    return null;
  }

  rapport(heard) {
    const { chaser } = this;
    const qso = this.qsos.at(-1);
    if (heard.qrs) return this.slower();
    const { portable } = chaser;
    if (heard.query && !(heard.cq && !heard.counts)) {
      if (heard.counts) qso.queries++;
      if (portable) {
        if (heard.refGiven) chaser.hasRef = true;
        const ref = spokenReference(portable.ref);
        const number = ref.split(' ')[1];
        if (heard.wantsNumber) return this.send(`NR ${number} ${number} BK`);
        return this.send(heard.wantsRef ? `REF ${ref} ${ref} BK` : `${heard.called ? `${chaser.call} ` : ''}${chaser.report} ${chaser.report} REF ${ref} ${ref} BK`);
      }
      return this.send(heard.called ? `${chaser.call} ${chaser.report} ${chaser.report} BK` : `${chaser.report} ${chaser.report} BK`);
    }
    if (portable) {
      const question = this.missing(heard);
      if (question) return this.send(question);
    }
    if (heard.cq) { this.free(); return this.s2s && heard.wantsPortable ? this.nextPortable() : this.next(); }
    if (heard.bye || heard.ownHeard || (portable && (heard.confirm || heard.refGiven))) {
      return this.send(this.pick(['EE', '73 EE', 'TU 73 EE', '73 GL EE']), () => this.free());
    }
    if (heard.report) { qso.given = heard.report; return this.send(`R R ${chaser.report} BK`); }
    // Auch hier fragt er nur einmal nach. Sonst hängt das QSO fest.
    if (!chaser.unclear) { chaser.unclear = true; return this.send('AGN? BK'); }
    this.send('73 EE', () => this.free());
  }

  slower() {
    this.chaser.wpm = Math.max(5, this.chaser.wpm - 3);
    this.transmit(this.last, undefined, this.calling);
  }

  free() { this.stage = 'frei'; this.crowd = this.crowd.filter((c) => c !== this.chaser); this.chaser = null; this.nudges = 0; this.quietSince = this.clock.now(); this.onChange(this); }

  next() {
    this.stage = 'gerufen';
    this.nudges = 0;
    this.gaveUp = false;
    this.unheard = false;
    if (this.pileup !== 'kein') {
      this.gather();
      return this.callUp(this.crowd);
    }
    this.select(this.newChaser());
    this.send(this.callOf(this.chaser));
  }

  /** Unter je fünf Chasern ist einer, der selbst aktiviert */
  drawPortable() {
    if (!this.s2s) return false;
    if (!this.deck.length) { const at = Math.floor(this.random() * 5); this.deck = [0, 1, 2, 3, 4].map((i) => i === at); }
    return this.deck.pop();
  }

  newChaser(portable = this.drawPortable()) {
    const known = [this.own, ...this.qsos.map((q) => q.call), ...this.crowd.map((c) => c.call)];
    let call, ref;
    do {
      call = generateCallsign(this.random).replace('/P', '');
      ref = portable ? referenceFor(call, this.program, this.random) : null;
    } while (known.some((k) => k.includes(call) || call.includes(k)) || (portable && (!ref || ref === this.ref)));
    if (portable) call += '/P';
    const received = this.pick(['599', '579', '559', '559', '579', '539', '589', '569', '449']);
    const report = received === '599' ? this.pick(['5NN', '599']) : received;
    const straight = this.chaserKey === 'straight' || (this.chaserKey === 'gemischt' && this.random() < 0.5);
    const chaser = {
      call, report,
      reply: this.pick([`R TU ${report} ${report} BK`, `R ${this.greeting} UR ${report} ${report} BK`, `R TU UR ${report} ${report} BK`, `TU ${report} ${report} 73 BK`]),
      wpm: this.wpm - Math.floor(this.random() * 4),
      hz: Math.min(900, Math.max(400, this.hz + 10 * Math.round(12 * this.random() - 6))),
      swing: straight ? SWING : 0,
      name: this.names ? firstName(call, this.random) : '',
    };
    if (portable) chaser.portable = { ref, announced: !['4', 'chaos'].includes(this.pileup) || this.random() < 0.5 };
    if (this.pileup === 'kein') return chaser;
    // Im Pile-up hat jeder seine eigene Tonhöhe, sonst wären sie nicht zu trennen.
    const chaos = this.pileup === 'chaos';
    const offsets = chaos ? [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150] : [-100, -60, -20, 20, 60, 100];
    chaser.hz = this.hz + this.pick(offsets.filter((o) => !this.crowd.some((c) => c.hz === this.hz + o)));
    chaser.level = (chaos ? 0.35 : 0.75) + (chaos ? 0.65 : 0.25) * this.random();
    if (chaos && !portable && this.crowd.filter((c) => c.rude).length < 3 && this.random() < 0.25) this.makeRude(chaser);
    return chaser;
  }

  /** Der ausgewählte Chaser gibt. rude ruft ihm dazwischen. */
  send(text, then, rude) {
    this.transmit([{ chaser: this.chaser, text }, ...(rude ? [{ chaser: rude, text: rude.call, delay: 600 }] : [])], then);
  }

  transmit(calls, then = () => {}, calling = false) {
    this.calling = calling;
    this.cancel();
    this.last = calls;
    this.nobody = false;
    this.then = then;
    this.hearing = true;
    this.keyedAt = null;
    this.onChange(this);
    const list = calls.map(({ chaser: { wpm, hz, swing, level, portable }, text, delay }) => {
      const ref = portable && spokenReference(portable.ref); // Referenzen kommen langsamer
      return { text, wpm, hz, swing, level, delay, slow: ref ? (text.startsWith('NR ') ? ref.split(' ')[1] : ref) : '' };
    });
    const [{ text, wpm, hz, swing, slow }] = list;
    const id = ++this.playId;
    const how = this.pileup === 'kein' ? { wpm, hz, swing, slow } : { hz: this.hz };
    this.play(this.pileup === 'kein' ? text : list, how, () => {
      if (id !== this.playId) return;
      if (this.stage === 'rapport') this.qsos.at(-1).received = plainReport(this.chaser.report);
      this.later(SETTLE, () => {
        this.hearing = false;
        this.quietSince = this.clock.now();
        then();
        this.onChange(this);
      });
    });
  }

  // -- Pause und Schluss --

  /** Eine unterbrochene Ausgabe beginnt danach von vorn. */
  setPaused(paused) {
    if (paused === this.paused || this.stage === 'ende') return;
    this.paused = paused;
    this.keyedAt = null;
    if (paused) {
      this.playId++;
      this.stop();
      this.cancel();
      this.keyDown = false;
      this.activeMs = this.duration;
      this.activeSince = null;
    } else {
      this.activeSince = this.quietSince = this.clock.now();
      if (this.hearing) return this.transmit(this.last, this.then, this.calling);
    }
    this.onChange(this);
  }

  finish() {
    if (this.stage === 'ende') return;
    this.playId++;
    this.stop();
    this.cancel();
    this.activeMs = this.duration;
    this.activeSince = null;
    this.hearing = false;
    this.stage = 'ende';
    this.onQrt();
  }
}

// ---- Auswertung ----

/** Anzahl Zeichen, die verschieden sind, fehlen oder zu viel sind */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/**
 * Vergleicht das Log mit dem, was auf dem Band war.
 * Jeder Eintrag bekommt ok, points, named, queries und errors: 'ruf', 'ges', 'emp', 'ref', 'ohneRef', 'doppelt' oder 'keins'. qso ist das passende QSO.
 */
export function evaluate({ log, qsos, wpm, program }) {
  const made = qsos.filter((q) => q.received);
  const open = new Set(made);
  const match = log.map((entry) => {
    const qso = [...open].find((q) => q.call === entry.call);
    if (qso) open.delete(qso);
    return qso;
  });
  const entries = log.map((entry, i) => {
    let qso = match[i];
    let errors = [];
    if (qso) {
      if (plainReport(entry.given) !== qso.given) errors.push('ges');
      if (plainReport(entry.received) !== qso.received) errors.push('emp');
      const ref = plainReference(entry.ref ?? '');
      if (qso.ref && ref !== qso.ref) errors.push('ref');
      if (!qso.ref && ref) errors.push('ohneRef');
    } else if (made.some((q) => q.call === entry.call)) errors = ['doppelt'];
    else {
      [qso] = [...open].filter((q) => distance(q.call, entry.call) <= 3).sort((a, b) => distance(a.call, entry.call) - distance(b.call, entry.call));
      if (qso) open.delete(qso);
      errors = [qso ? 'ruf' : 'keins'];
    }
    const ok = !errors.length;
    const named = ok && !!qso.named;
    return { ...entry, qso, ok, named, errors, queries: qso?.queries ?? 0, points: ok ? score({ repetitions: qso.queries, wpm, reaction: 0, wait: Infinity }) + (named ? NAME_POINTS : 0) : 0 };
  });
  const right = entries.filter((e) => e.ok).length;
  const portable = entries.filter((e) => e.ok && e.qso.ref).length; // S2S oder P2P
  const success = right >= GOAL[program];
  const qsoPoints = entries.reduce((sum, e) => sum + e.points, 0);
  return { entries, right, portable, goal: GOAL[program], success, qsoPoints, points: qsoPoints + (success ? SUCCESS_POINTS : 0), missing: [...open].map((q) => q.call) };
}
