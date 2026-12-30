import { schedule } from './morse.js';
import { generateCallsign } from './callsigns.js';

const RAMP = 0.005;
export const LEAD_IN = 0.4;
// Startwerte, nach Gehör anzupassen
// half: Sekunden von einem Berg zum nächsten Tal, floor und valley: tiefstes und höchstes Tal
const QSB = { mittel: { floor: 0.35, valley: 0.6, half: [1.5, 4.5] }, stark: { floor: 0.08, valley: 0.35, half: [0.8, 3.5] } };
const QRM = { mittel: { level: 0.3, stations: 1 }, stark: { level: 0.7, stations: 2 } };
export const QRN_LEVEL = 0.04;
const VOLUME = 0.5;

const between = (a, b) => a + Math.random() * (b - a);
const RISE = Float32Array.from({ length: 33 }, (_, i) => (1 - Math.cos((Math.PI * i) / 32)) / 2);
const FALL = RISE.slice().reverse();

/** Störstationen: Tonhöhe, Lautstärke 0 bis 1 und Zeitplan, vom Beginn des Vorlaufs an */
export function stations(qrm, hz, duration) {
  if (!QRM[qrm]) return [];
  return Array.from({ length: QRM[qrm].stations }, () => {
    const offset = between(120, 350) * (Math.random() < 0.5 ? -1 : 1);
    const text = Array.from({ length: 6 }, () => generateCallsign()).join(' ');
    const { tones } = schedule(text, between(14, 24));
    return { hz: Math.max(250, hz + offset), level: QRM[qrm].level, tones: tones.filter((t) => t.start + t.length < duration + LEAD_IN * 1000) };
  });
}

/** Verkleinert alle Töne gemeinsam, wenn ihre Summe über most läge. Sonst übersteuert die Ausgabe und kratzt. */
export const headroom = (levels, most = 1) => Math.min(1, most / levels.reduce((a, b) => a + b, 0));

/**
 * Schwund: Funktion der Zeit in Sekunden, Ergebnis 0 bis 1. Berge und Täler wechseln sich ab, aber
 * jedes dauert verschieden lang und ist verschieden hoch oder tief. Jeder Aufruf gibt einen neuen Verlauf.
 */
export function fading(qsb) {
  if (!QSB[qsb]) return () => 1;
  const { floor, half, valley } = QSB[qsb];
  let high = Math.random() < 0.5;
  const next = (t) => { high = !high; return { t, v: high ? between(0.75, 1) : between(floor, valley) }; };
  const points = [next(-between(0, half[1]))];
  return (t) => {
    while (points.length < 2 || points.at(-1).t <= t) points.push(next(points.at(-1).t + between(...half)));
    const k = points.findIndex((p) => p.t > t);
    const [a, b] = [points[Math.max(0, k - 1)], points[k]];
    return a.v + (b.v - a.v) * (0.5 - 0.5 * Math.cos((Math.PI * Math.max(0, t - a.t)) / (b.t - a.t)));
  };
}

export const VOICES = 3; // so viele Stimmen gibt das Interface gleichzeitig aus

/**
 * Verteilt eine Ausgabe auf höchstens drei Stimmen. Zeiten in ms ab Beginn, mit Vorlauf.
 * what: ein Text oder fürs Pile-up eine Liste von Chasern { text, wpm, hz, swing, slow, level, delay }.
 * Rufen mehr als drei, kommen die übrigen dran, sobald eine Stimme frei ist. Chaser mit delay setzen
 * frühestens dann ein. Störstationen (QRM) sind im Pile-up nur zu hören, solange eine Stimme frei ist.
 */
export function arrange(what, { wpm, hz, extraGap, qsb, qrm, swing, slow }) {
  const lead = LEAD_IN * 1000;
  const shift = (tones, by) => tones.map((t) => ({ ...t, start: t.start + by }));
  if (typeof what === 'string') {
    const { tones, duration } = schedule(what, wpm, extraGap, swing, slow);
    const others = stations(qrm, hz, duration).map((s, i) => ({ voice: i + 1, hz: s.hz, level: s.level, fade: () => 1, tones: shift(s.tones, 50) }));
    return { parts: [{ voice: 0, hz, level: 1, fade: fading(qsb), tones: shift(tones, lead) }, ...others], end: lead + duration };
  }
  const free = Array(VOICES).fill(0); // ab wann jede Stimme wieder frei ist
  const busy = free.map(() => []);
  const parts = [];
  let next = 0;
  for (const c of what) {
    const { tones, duration } = schedule(c.text, c.wpm, extraGap, c.swing, c.slow);
    const from = Math.max(next, c.delay ?? 0);
    let voice = free.findIndex((t) => t <= from);
    if (voice < 0) voice = free.indexOf(Math.min(...free));
    const start = Math.max(from, free[voice]);
    next = start + between(100, 900);
    free[voice] = start + duration + between(150, 500);
    busy[voice].push([lead + start - 60, lead + start + duration + 60]);
    parts.push({ voice, hz: c.hz, level: c.level ?? 1, fade: fading(qsb), tones: shift(tones, lead + start) });
  }
  const end = Math.max(...busy.flat().map(([, to]) => to - 60));
  stations(qrm, hz, end - lead).forEach((s, i) => {
    const voice = VOICES - 1 - i;
    // Nur ganze Töne in den Lücken, nach jeder Lücke als neuer Teil, damit die Tonhöhe wieder stimmt
    const runs = new Map();
    for (const t of shift(s.tones, 50)) {
      if (busy[voice].some(([a, b]) => t.start < b && t.start + t.length > a)) continue;
      const gap = busy[voice].filter(([a]) => a < t.start).length;
      runs.set(gap, [...(runs.get(gap) ?? []), t]);
    }
    for (const tones of runs.values()) parts.push({ voice, hz: s.hz, level: s.level, fade: () => 1, tones });
  });
  return { parts, end };
}

/** Lauteste Stelle jeder Stimme, für headroom() */
export const peaks = (parts) => Array.from({ length: VOICES }, (_, v) => Math.max(0, ...parts.filter((p) => p.voice === v).map((p) => p.level)));

/** Gibt Rufzeichen über die Tonausgabe des Rechners aus. */
export class Player {
  /** volume(): Lautstärke 0 bis 1 */
  constructor(volume = () => 1) { this.nodes = []; this.volume = volume; }

  /** Muss aus einem Klick heraus aufgerufen werden, sonst bleibt der Ton gesperrt. */
  async unlock() {
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' });
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  play(call, conditions, done) {
    this.stop();
    const { ctx } = this;
    const begin = ctx.currentTime;
    const plan = arrange(call, conditions);
    const end = begin + plan.end / 1000;

    const out = this.keep(ctx.createGain());
    this.loud = VOLUME * headroom(peaks(plan.parts), 0.95 / VOLUME);
    this.out = out;
    out.gain.value = this.loud * this.volume();
    out.connect(ctx.destination);

    // Alle Stimmen laufen bis zum Schluss, das Ende der ersten ist also das Ende der Ausgabe.
    const [signal] = plan.parts.map(({ tones, hz, level, fade }) => {
      const fader = this.keep(ctx.createGain());
      fader.connect(out);
      if (QSB[conditions.qsb]) this.fade(fader.gain, begin, end, fade);
      return this.tone(tones, begin, end, hz, level, fader);
    });
    if (conditions.qrn === 'leicht') this.noise(begin, end, conditions.hz, out);

    signal.onended = () => {
      if (this.current !== signal) return;
      // Der letzte Ton ist erst nach der Verzögerung der Ausgabe zu hören.
      this.timer = setTimeout(done, (ctx.outputLatency || 0) * 1000);
    };
    this.current = signal;
  }

  /** Spielt fertig berechneten Ton (riff.js). Ergebnis: ms, bis er zu hören ist. */
  sing(sides) {
    this.stop();
    this.sung = this.ctx.currentTime;
    this.join(sides, 0);
    return (this.ctx.outputLatency || 0) * 1000;
  }

  /** Zweiter Teil zu sing(), beginnt ms nach dem ersten. Kommt er zu spät, steigt er an der Stelle ein, an der er sein müsste. */
  join(sides, ms) {
    const { ctx } = this;
    const source = this.keep(ctx.createBufferSource());
    const out = this.keep(ctx.createGain());
    source.buffer = ctx.createBuffer(sides.length, sides[0].length, ctx.sampleRate);
    sides.forEach((samples, side) => source.buffer.copyToChannel(samples, side));
    out.gain.value = VOLUME;
    source.connect(out).connect(ctx.destination);
    const at = this.sung + ms / 1000;
    const late = Math.max(0, ctx.currentTime - at);
    source.start(at, late);
  }

  /** Die Lautstärke hat sich geändert, sie gilt auch für das, was gerade läuft. */
  adjust() {
    if (this.out) this.out.gain.value = this.loud * this.volume();
    if (this.ambient) this.ambient.out.gain.value = VOLUME * this.volume();
  }

  stop() {
    this.current = null;
    this.out = null;
    clearTimeout(this.timer);
    for (const node of this.nodes) {
      if (node.stop) try { node.stop(); } catch { /* schon beendet */ }
      node.disconnect();
    }
    this.nodes = [];
  }

  keep(node) { this.nodes.push(node); return node; }

  /** Zeiten der Töne in ms ab begin */
  tone(tones, begin, end, hz, level, target) {
    const osc = this.keep(this.ctx.createOscillator());
    const gain = this.keep(this.ctx.createGain());
    osc.frequency.value = hz;
    gain.gain.value = 0;
    const rise = RISE.map((v) => v * level);
    const fall = FALL.map((v) => v * level);
    for (const { start: s, length } of tones) {
      const on = begin + s / 1000;
      gain.gain.setValueCurveAtTime(rise, on, RAMP);
      gain.gain.setValueCurveAtTime(fall, on + length / 1000, RAMP);
    }
    osc.connect(gain).connect(target);
    osc.start(begin + 0.01);
    osc.stop(end + 0.02);
    return osc;
  }

  fade(param, from, to, level) {
    const seconds = to - from;
    param.setValueCurveAtTime(Float32Array.from({ length: Math.ceil(seconds * 20) + 2 }, (_, i) => level(i / 20)), from, seconds);
  }

  /** Bandrauschen, das im Training durchgehend läuft, unabhängig von play() und stop() */
  background(on, hz) {
    if (on === !!this.ambient) return;
    if (!on) {
      const { source, gain } = this.ambient;
      gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      source.stop(this.ctx.currentTime + 0.15);
      this.ambient = null;
      return;
    }
    const out = this.ctx.createGain();
    out.gain.value = VOLUME * this.volume();
    out.connect(this.ctx.destination);
    this.ambient = { ...this.noiseSource(hz, out), out };
    this.ambient.source.start();
  }

  noise(from, to, hz, target) {
    const { source, filter, gain } = this.noiseSource(hz, target);
    this.nodes.push(source, filter, gain);
    source.start(from);
    source.stop(to + 0.3);
  }

  noiseSource(hz, target) {
    const { ctx } = this;
    if (!this.noiseBuffer) {
      this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    filter.type = 'bandpass';
    filter.frequency.value = hz;
    filter.Q.value = 1;
    gain.gain.value = QRN_LEVEL;
    source.connect(filter).connect(gain).connect(target);
    return { source, filter, gain };
  }
}

const LATE = 0.03; // Sekunden, höchstens so viel wird ein Ton am Ende verlängert

/**
 * Seitenton aus dem Rechner. Das Interface meldet jeden Ton der Taste, hier läuft dafür ein Oszillator,
 * den key() nur laut und leise macht. Er hat eine eigene Ausgabe mit dem kleinsten Puffer, den der Rechner erlaubt.
 * Das halbiert die Verzögerung gegenüber der Ausgabe von Player.
 */
export class Sidetone {
  constructor() { this.muted = false; }

  /** hz, volume 0 bis 1. null schaltet ihn ab. */
  configure(settings) {
    this.settings = settings;
    if (!settings) { this.release(); this.ctx?.suspend(); return; }
    if (!this.ctx) this.build(new AudioContext({ latencyHint: 0 }));
    this.osc.frequency.value = settings.hz;
    this.ctx.resume(); // Die Ausgabe läuft ab jetzt durch, damit der erste Ton nicht zu spät kommt.
  }

  /** Solange ein Rufzeichen läuft */
  mute(on) { this.muted = on; if (on) this.release(); }

  /** on: Beginn oder Ende eines Tons, t: Zeitpunkt der Meldung in ms */
  key(on, t) {
    const { ctx } = this;
    if (!on) return this.release(t);
    if (!this.settings || this.muted || this.tone) return;
    if (ctx.state !== 'running') { ctx.resume(); return; } // zum Beispiel nach dem Ruhezustand
    const at = Math.max(ctx.currentTime, this.free);
    const level = VOLUME * this.settings.volume;
    try { this.gain.gain.setValueCurveAtTime(RISE.map((v) => v * level), at, RAMP); } catch { return; } // lieber ein Ton weniger als eine verlorene Taste
    this.tone = { at, t, level };
  }

  /** Beginnt die Ausgabe eines Tons etwas verspätet, endet er auch so viel später, damit seine Länge stimmt. */
  release(t) {
    if (!this.tone) return;
    const { at, t: from, level } = this.tone;
    this.tone = null;
    const now = this.ctx.currentTime;
    const planned = t === undefined ? now : Math.min(at + (t - from) / 1000, now + LATE);
    const end = Math.max(now, planned, at + RAMP + 0.001);
    try { this.gain.gain.setValueCurveAtTime(FALL.map((v) => v * level), end, RAMP); } catch { this.gain.gain.cancelScheduledValues(0); this.gain.gain.value = 0; }
    this.free = end + RAMP + 0.001;
  }

  build(ctx) {
    this.ctx = ctx;
    this.free = 0;
    this.osc = ctx.createOscillator();
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.osc.connect(this.gain).connect(ctx.destination);
    this.osc.start();
  }

  /** Geschätzte Zeit in ms von der Meldung bis zum Ton, 0 solange der Rechner sie nicht kennt */
  get delay() {
    const { ctx } = this;
    return ctx?.outputLatency ? Math.round((ctx.baseLatency + ctx.outputLatency) * 1000) : 0;
  }
}
