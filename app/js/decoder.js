import { decode, ditMs, UNREADABLE } from './morse.js';

export const NOTE = { DIT: 60, DAH: 61, STRAIGHT: 62, RING: 63 };

/** Spielraum bei der Prüfung des Timings: Jede Grenze liegt um diesen Anteil weiter aussen. */
const TOLERANCE = 0.15;
const below = (value, limit) => value < limit * (1 - TOLERANCE);
const above = (value, limit) => value > limit * (1 + TOLERANCE);

/** Kein Zeichen in Rufzeichen hat mehr Elemente. Was länger ist, sind zwei zusammengelaufene Zeichen. */
const LONGEST = 6;

/**
 * So viele ms wartet poll() mit dem Abschliessen. Ist der Rechner kurz beschäftigt, kommt die Meldung zum nächsten Ton
 * erst nach poll() an, und das Zeichen zerfiele. Die Meldungen selbst tragen ihre genaue Zeit.
 */
const LATE = 50;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Macht aus den Meldungen des Interface Zeichen und prüft ihr Timing.
 * Zeiten in Millisekunden. poll() regelmässig aufrufen, es schliesst Zeichen und Antwort ab.
 */
export class Decoder {
  constructor({ wpm, extraGap = 0, onChar = () => {}, onEnd = () => {} }) {
    this.nominal = ditMs(wpm);
    this.extraGap = extraGap;
    this.onChar = onChar;
    this.onEnd = onEnd;
    this.reset();
  }

  reset() {
    this.dit = this.nominal;
    this.elements = [];
    this.chars = 0;
    this.toneStart = null;
    this.lastOff = null;
    this.lastCharEnd = null;
    this.ended = false;
  }

  get active() { return this.toneStart !== null || this.lastOff !== null; }

  key(note, on, t) {
    if (this.ended || note === NOTE.RING) return;
    if (on) {
      this.settle(t);
      if (this.ended) return;
      this.toneStart = t;
      return;
    }
    if (this.toneStart === null) return; // begann vor dem Geben
    const length = t - this.toneStart;
    const straight = note === NOTE.STRAIGHT;
    const dah = straight ? length >= 2 * this.dit : note === NOTE.DAH;
    const gap = this.elements.length ? this.toneStart - this.lastOff : null;
    this.elements.push({ dah, length, gap, straight, start: this.toneStart });
    // Der Straight Key gibt das Tempo nicht vor, darum folgt der Massstab der Hand.
    if (straight) {
      const measured = dah ? length / 3 : length;
      this.dit = clamp(0.7 * this.dit + 0.3 * measured, this.nominal / 1.6, this.nominal * 1.6);
    }
    this.toneStart = null;
    this.lastOff = t;
  }

  poll(t) { this.settle(t - LATE); }

  /** Schliesst ab, was nach der Stille bis t fertig ist */
  settle(t) {
    if (this.ended || this.toneStart !== null || this.lastOff === null) return;
    const silence = t - this.lastOff;
    if (this.elements.length && silence >= 2 * this.dit) this.closeChar();
    if (!this.elements.length && silence >= this.wordGap()) {
      this.ended = true;
      this.onEnd();
    }
  }

  /** Wortabstand: 7 Punktlängen, bei Farnsworth im gleichen Verhältnis länger */
  wordGap() { return (7 + (7 / 3) * this.extraGap) * this.dit; }

  closeChar() {
    const char = decode(this.elements.map((e) => (e.dah ? '-' : '.')).join(''));
    const gap = this.lastCharEnd === null ? null : (this.elements[0].start - this.lastCharEnd) / this.dit;
    // Eine Pause im Zeichen, die für eine neue Grenze zu kurz war. Beim Paddle macht der Keyer innen genau eine Punktlänge.
    const tight = this.elements.some((e) => e.gap !== null && e.gap >= (e.straight ? 1.5 : 1.3) * this.dit);
    let timing = this.judge(gap);
    if (char === UNREADABLE && ['gut', 'element'].includes(timing)) timing = tight || this.elements.length > LONGEST ? 'knapp' : 'unlesbar';
    this.lastCharEnd = this.lastOff;
    this.elements = [];
    this.chars++;
    this.onChar({ char, timing, tight, gap: gap === null ? null : Math.round(gap * 10) / 10 });
  }

  /** Massstab 1:3:7. Beim Paddle zählen nur die Abstände, die Elemente macht der Keyer. */
  judge(gap) {
    if (gap !== null && below(gap, 2.4)) return 'knapp';
    if (gap !== null && above(gap, 5 + this.extraGap)) return 'weit';
    const uneven = this.elements.some((e) => {
      if (!e.straight) return false;
      const length = e.length / this.dit;
      const inside = e.gap === null ? 1 : e.gap / this.dit;
      return (e.dah ? below(length, 2.2) || above(length, 4.2) : below(length, 0.5) || above(length, 1.6)) || below(inside, 0.45) || above(inside, 1.8);
    });
    return uneven ? 'element' : 'gut';
  }
}
