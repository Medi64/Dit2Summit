import { Decoder } from './decoder.js';
import { score, firstTryRate } from './scoring.js';

export const BLOCK_SIZE = 20;
const PATIENCE = 3; // so viele Wortabstände wartet die App, solange das Rufzeichen bis hierher stimmt, aber noch nicht fertig ist
const HOLD = { richtig: 1700, falsch: 3000, loesung: 3000 };

/**
 * Ablauf eines Blocks. Kennt weder Bildschirm noch Tonausgabe:
 *   play(call, done) gibt ein Rufzeichen aus und ruft done nach dem Ende auf, stop() bricht ab.
 *   clock liefert now(), after(ms, fn) und cancel(id).
 * notes: Der Benutzer schreibt zuerst auf. Die Wartezeit läuft dann erst ab noted().
 *   Steht nach der Wartezeit nichts oder etwas Falsches im Feld und gibt er nicht, kommt das Rufzeichen nochmals.
 * settle: ms Ruhe zwischen dem Ende des Rufzeichens und dem Geben, solange bleibt der Mithörton stumm.
 * Phasen: bereit (bis start()), hoeren, geben, richtig, falsch, loesung, ende
 */
export class Session {
  constructor({ calls, wpm, keyWpm = wpm, extraGap = 0, maxRepetitions = 4, wait = 2000, notes = false, settle = 0, play, stop, clock, onChange = () => {}, onEnd = () => {} }) {
    Object.assign(this, { calls, wpm, keyWpm, extraGap, maxRepetitions, wait, notes, settle, play, stop, clock, onChange, onEnd });
    this.index = 0;
    this.repetition = 0;
    this.results = [];
    this.tries = []; // Fehlversuche beim aktuellen Rufzeichen, zum Nachvollziehen gespeichert
    this.points = 0;
    this.typed = [];
    this.note = '';
    this.keyDown = false;
    this.timing = { gut: 0, knapp: 0, weit: 0, element: 0 };
    this.paused = false;
    this.timer = null;
    this.playId = 0;
    this.activeMs = 0;
    this.activeSince = null;
    this.phase = 'bereit';
  }

  get call() { return this.calls[this.index]; }
  get duration() { return this.activeMs + (this.activeSince === null ? 0 : this.clock.now() - this.activeSince); }
  get rate() { return firstTryRate(this.results); }

  start() {
    this.activeSince = this.clock.now();
    this.listen();
  }

  set(phase) { this.phase = phase; this.onChange(this); }

  later(ms, fn) {
    this.clock.cancel(this.timer);
    this.next = fn;
    this.timer = this.clock.after(ms, fn);
  }

  /**
   * Zeigt ein Ergebnis und macht dann mit fn weiter. Tastet oder schreibt der Benutzer noch,
   * beginnt die Zeit nach jedem Tastendruck neu, damit kein Rufzeichen dazwischenkommt.
   */
  hold(phase, fn) {
    this.set(phase);
    this.later(HOLD[phase], fn);
  }

  extendHold() {
    if (this.paused || !(this.phase in HOLD)) return;
    if (this.keyDown) this.clock.cancel(this.timer);
    else this.later(HOLD[this.phase], this.next);
  }

  /** missed: der falsche Text im Feld, wenn das Rufzeichen deswegen nochmals kommt */
  listen(missed = '') {
    this.missed = missed;
    this.clearInput();
    this.reason = null;
    this.ready = !this.notes;
    this.set('hoeren');
    const id = ++this.playId;
    this.play(this.call, () => { if (id === this.playId) this.later(this.settle, () => this.expect()); });
  }

  expect() {
    this.expectedAt = this.clock.now();
    this.reaction = null;
    this.decoder = new Decoder({
      wpm: this.keyWpm, extraGap: this.extraGap,
      onChar: (c) => { this.typed.push(c); this.onChange(this); },
      onEnd: () => this.judge(),
    });
    const word = this.decoder.wordGap.bind(this.decoder);
    this.decoder.wordGap = () => word() * (this.unfinished ? PATIENCE : 1);
    this.set('geben');
    if (this.ready) this.startWait();
    else if (this.note !== this.call) this.startWait();
  }

  /** Stimmt alles bisher Gegebene, fehlt aber noch etwas? */
  get unfinished() {
    const given = this.typed.map((c) => c.char).join('');
    return given.length > 0 && given.length < this.call.length && this.call.startsWith(given);
  }

  startWait() {
    if (!Number.isFinite(this.wait)) return;
    this.later(this.wait, () => {
      if (!this.notes || this.note === this.call || this.repetition >= this.maxRepetitions) return this.wrong('zeit');
      this.log('notiz');
      this.repetition++;
      this.listen(this.note);
    });
  }

  /** Meldet jede Änderung im Eingabefeld. Die Wartezeit beginnt mit jedem Tastendruck neu. */
  writing(note) {
    this.note = note;
    this.extendHold();
    if (this.phase !== 'geben' || this.paused || this.ready || this.reaction !== null) return;
    this.clock.cancel(this.timer);
    if (note !== this.call) this.startWait();
  }

  /** Fertig aufgeschrieben. Wer ohne diese Meldung zu geben beginnt, wird ebenfalls gewertet. */
  noted() {
    if (this.ready || this.paused || !['hoeren', 'geben'].includes(this.phase)) return;
    this.ready = true;
    if (this.phase === 'geben' && this.reaction === null) {
      this.expectedAt = this.clock.now();
      this.startWait();
    }
    this.onChange(this);
  }

  /** Meldung des Interface, t in der Zeit von clock.now() */
  key(note, on, t) {
    this.keyDown = on;
    this.extendHold();
    if (this.phase !== 'geben' || this.paused) return;
    // Ein Ton, der noch vor dem Ende der Ausgabe begann, zählt nicht.
    if (on && this.reaction === null) {
      this.reaction = Math.max(0, t - this.expectedAt);
      this.clock.cancel(this.timer);
    }
    this.decoder.key(note, on, t);
  }

  poll() {
    if (this.phase === 'geben' && !this.paused) this.decoder.poll(this.clock.now());
  }

  judge() {
    const given = this.typed.map((c) => c.char).join('');
    // Stimmt das Rufzeichen nicht, sind Zeichen mit einer Pause im Innern vermutlich zusammengelaufen.
    if (given !== this.call) for (const c of this.typed) if (c.tight && c.timing === 'gut') c.timing = 'knapp';
    const uneven = this.typed.some((c) => !['gut', 'unlesbar'].includes(c.timing));
    if (given !== this.call) return this.wrong(uneven ? 'timing' : 'zeichen');
    for (const c of this.typed) this.timing[c.timing]++;
    // Auch ein richtiges Rufzeichen gilt nur mit richtigem Timing.
    if (uneven) return this.wrong('timing');
    const points = score({ repetitions: this.repetition, wpm: this.wpm, reaction: this.reaction, wait: this.wait });
    this.finish(this.repetition ? 'wdh' : 'gut', points, 'richtig');
  }

  /** Hält fest, was gegeben und aufgeschrieben wurde */
  log(reason) {
    this.tries.push({ reason, given: this.typed.map((c) => c.char).join(''), note: this.note, timing: this.typed.map((c) => c.timing), gaps: this.typed.map((c) => c.gap) });
  }

  wrong(reason) {
    this.reason = reason;
    this.log(reason);
    if (this.repetition >= this.maxRepetitions) return this.finish('fehler', 0, 'loesung');
    this.hold('falsch', () => { this.repetition++; this.listen(); });
  }

  skip() {
    if (this.paused) this.resume(false);
    if (!['hoeren', 'geben', 'falsch'].includes(this.phase)) return;
    this.playId++;
    this.stop();
    this.reason = 'uebersprungen';
    this.finish('uebersprungen', 0, 'loesung');
  }

  finish(state, points, phase) {
    this.results.push({ call: this.call, state, points, repetitions: this.repetition, tries: this.tries });
    this.tries = [];
    this.lastPoints = points;
    this.points += points;
    this.hold(phase, () => {
      if (this.index + 1 >= this.calls.length) return this.end(true);
      this.index++;
      this.repetition = 0;
      this.note = '';
      this.listen();
    });
  }

  pause() {
    if (this.paused || this.phase === 'bereit' || this.phase === 'ende') return;
    this.paused = true;
    this.keyDown = false;
    this.playId++;
    this.stop();
    this.clock.cancel(this.timer);
    this.activeMs = this.duration;
    this.activeSince = null;
    this.onChange(this);
  }

  /** Eine unterbrochene Ausgabe oder Antwort beginnt von vorn und zählt nicht als Wiederholung. */
  resume(proceed = true) {
    if (!this.paused) return;
    this.paused = false;
    this.activeSince = this.clock.now();
    if (!proceed) return;
    if (this.phase === 'hoeren' || this.phase === 'geben') this.listen();
    else { this.onChange(this); this.later(600, this.next); }
  }

  end(complete = false) {
    if (this.phase === 'ende') return;
    this.playId++;
    this.stop();
    this.clock.cancel(this.timer);
    this.activeMs = this.duration;
    this.activeSince = null;
    this.phase = 'ende';
    const open = this.results.length === this.index && this.tries.length ? { call: this.call, tries: this.tries } : undefined;
    this.onEnd({ complete, open, points: this.points, results: this.results, rate: this.rate, timing: this.timing, duration: this.activeMs });
  }

  clearInput() { this.typed = []; this.decoder = null; this.reaction = null; }
}
