// Hard-Rock-Riff im Startbild, eigene Komposition. Es schliesst an den Jodler an und steht im selben Grundton (80 Hz, eine Oktave unter dem tiefsten Ton).
// Alles ist berechnet: gezupfte Saiten durch einen übersteuerten Röhrenverstärker mit Lautsprecherbox, Bass, Schlagzeug und etwas Raum.
import { LENGTH, yodel } from './jodler.js';

export const BEAT = 60000 / 144; // ms pro Schlag
export const BARS = 8; // vier Takte je Runde um den Gipfel
const STEP = BEAT / 4;
const ROOT = 80;
const RING = 2000; // ms, so lange klingt der Schlussakkord aus

/** Klang der Band. chord: Saiten des Powerchords als Vielfache des Grundtons, gain: Verzerrung, tight: Tiefen unter so viel Hertz fehlen vor der Verzerrung, low und high: Tiefen und Biss der Box in dB, bass und kick: Lautstärken */
const BAND = { chord: [1, 1.5, 2], gain: 5, tight: 100, low: 4, high: 6, bass: 0.55, kick: 1.3 };

// Powerchords: [Sechzehntel ab Taktbeginn, Halbtöne über dem Grundton, Länge in Sechzehnteln, abgedämpft]
const A = [[0, 0, 2], [2, 0, 1, 1], [3, 0, 1, 1], [4, 3, 2], [6, 0, 1, 1], [7, 0, 1, 1], [8, 5, 3], [11, 0, 1, 1], [12, 7, 2], [14, 5, 2]];
const B = [[0, 0, 2], [2, 0, 1, 1], [3, 0, 1, 1], [4, -2, 2], [6, 0, 1, 1], [7, 0, 1, 1], [8, 3, 2], [10, 5, 1], [11, 3, 1], [12, 0, 4]];
const END = [[0, 0, 2], [2, 0, 1, 1], [3, 0, 1, 1], [4, 3, 2], [6, 5, 2], [8, 8, 4], [12, 10, 4]];
const score = (bars) => bars.flatMap((bar, i) => bar.map(([step, ...rest]) => [step + 16 * i, ...rest]));
const CHORDS = score([A, B, A, B, A, B, A, END]);
// In der zweiten Runde kommt eine Sologitarre dazu, eine Oktave höher.
const C = [[0, 12, 4], [4, 15, 2], [6, 17, 6], [12, 15, 2], [14, 12, 2]];
const D = [[0, 10, 2], [2, 12, 6], [8, 15, 4], [12, 12, 4]];
const LEAD = score([[], [], [], [], C, D, C, [[0, 12, 4], [4, 15, 2], [6, 17, 2], [8, 20, 4], [12, 22, 4]]]);

// Schlagzeug je Takt in Sechzehnteln
const KICK = [0, 3, 8, 10, 11];
const SNARE = [4, 12];
const FILL = [[0, 'tom', 170], [1, 'tom', 170], [2, 'tom', 140], [3, 'tom', 140], [4, 'tom', 110], [5, 'tom', 110], [6, 'snare'], [7, 'snare']]; // Auftakt, zwei Schläge

export const PICKUP = LENGTH + 170; // ms ab Beginn des Jodlers, der Auftakt fällt ins ausklingende Echo
export const RIFF = PICKUP + 2 * BEAT; // erster Schlag
export const FINALE = RIFF + BARS * 4 * BEAT; // Schlussakkord

export const PUFF = FINALE + RING + 150; // Pointe: Es ist wieder still, dann furzt sie

/** Riff und Pointe ab dem Auftakt als [links, rechts], rate: Werte pro Sekunde. Nur die Band klingt links und rechts verschieden. */
export function band(rate) {
  const joke = puff(rate);
  const at = Math.round(((PUFF - PICKUP) * rate) / 1000);
  return riff(rate).map((side) => {
    const out = new Float32Array(at + joke.length);
    out.set(side);
    out.set(joke, at);
    return out;
  });
}

/** Alles am Stück: der Jodler, danach Riff und Pointe */
export function music(rate) {
  const song = yodel(rate);
  const at = Math.round((PICKUP * rate) / 1000);
  return band(rate).map((side) => {
    const out = new Float32Array(at + side.length);
    out.set(song);
    side.forEach((v, i) => { out[at + i] += v; });
    return out;
  });
}

/** Der Furz: unregelmässige tiefe Pulse mit etwas Luft, gegen Schluss höher, dann ein kleiner Nachzügler */
export function puff(rate) {
  const out = new Float32Array(Math.round(0.95 * rate));
  let seed = 5;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741824 - 1; };
  const body = [filter('peak', 260, rate, 1.4, 14), filter('peak', 720, rate, 2, 10), filter('low', 1900, rate), filter('high', 70, rate)];
  let [phase, wobble, soft, strength] = [0, 0, 0, 1];
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const second = t > 0.68;
    const x = second ? (t - 0.68) / 0.13 : t / 0.6; // Anteil des laufenden Stosses
    const loud = x < 1 ? Math.min(1, x * (second ? 8 : 14)) * (1 - x) ** 0.45 * (second ? 0.6 : 1) : 0;
    phase += (((second ? 105 : 78 - 22 * Math.sin(Math.PI * x) + 45 * x ** 3) * (1 + wobble)) / rate);
    if (phase >= 1) { phase -= 1; wobble = random() * 0.16; strength = 0.75 + 0.25 * random(); }
    const flap = phase < 0.32 ? Math.sin((Math.PI * phase) / 0.32) ** 2 * strength : 0;
    soft += (flap * loud * (1 + 0.5 * random()) - soft) * 0.35;
    out[i] = body.reduce((v, f) => f(v), soft);
  }
  const peak = out.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  return out.map((v, i) => (0.6 * v / peak) * Math.min(1, (out.length - i) / (0.05 * rate)));
}

/** Das Riff ab dem Auftakt als [links, rechts] */
export function riff(rate) {
  const length = Math.ceil(((FINALE - PICKUP + RING) * rate) / 1000);
  let seed = 11; // fester Zufall, so klingt jeder Start gleich
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741824 - 1; };
  const first = 2 * BEAT;
  const last = first + BARS * 4 * BEAT;
  const place = (score) => score.map(([step, tone, steps, muted]) => ({ at: first + step * STEP, hz: ROOT * 2 ** (tone / 12), ms: steps * STEP - (muted ? 0 : 12), muted }));
  const notes = [...place(CHORDS), { at: last, hz: ROOT, ms: RING }];
  const lead = [...place(LEAD), { at: last, hz: ROOT * 2, ms: RING }].map((note) => ({ ...note, hz: note.hz * 2, sings: true }));
  // Links und rechts spielt je eine eigene Aufnahme, nie ganz gleich. Solo, Bass und Schlagzeug stehen in der Mitte.
  const guitars = [0, 1].map(() => guitar(notes, length, rate, random, BAND.chord));
  const solo = guitar(lead, length, rate, random, [1]);
  const low = bass(notes, length, rate, random);
  const beat = drums(first, last, length, rate, random, BAND.kick);
  const sides = [0, 1].map((side) => {
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) out[i] = 0.62 * guitars[side][i] + 0.14 * guitars[1 - side][i] + 0.36 * solo[i] + BAND.bass * low[i] + 1.15 * beat[i];
    return room(out, rate, side);
  });
  // Lautstärke unter dem Jodler, Spitzen weich begrenzt, Ausklang bis zur Stille
  let sum = 0;
  for (const side of sides) for (const v of side) sum += v * v;
  const gain = 0.24 / Math.sqrt(sum / length / 2);
  const tail = (RING * rate) / 1000;
  return sides.map((side) => side.map((v, i) => 0.85 * Math.tanh((v * gain) / 0.85) * Math.min(1, ((length - i) / tail) * 1.6) ** 1.5));
}

/** Proberaum: kurzer, dumpfer Nachhall, links und rechts verschieden */
function room(dry, rate, side) {
  const lines = [0.0231, 0.0297, 0.0353, 0.0411].map((seconds) => ({ line: new Float32Array(Math.round((seconds + side * 0.0017) * rate)), at: 0, soft: 0 }));
  const clear = filter('high', 180, rate);
  return dry.map((v) => {
    const input = clear(v);
    let wet = 0;
    for (const echo of lines) {
      const back = echo.line[echo.at];
      echo.soft += (back - echo.soft) * 0.4;
      echo.line[echo.at] = input + 0.68 * echo.soft;
      echo.at = (echo.at + 1) % echo.line.length;
      wet += back;
    }
    return v + 0.07 * wet;
  });
}

/** Filter zweiter Ordnung: 'low', 'high' oder 'peak' mit Verstärkung in dB */
export function filter(kind, hz, rate, q = 0.707, db = 0) {
  const w = (2 * Math.PI * hz) / rate;
  const c = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const g = 10 ** (db / 40);
  const [b0, b1, b2, a0, a2] = {
    low: [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + alpha, 1 - alpha],
    high: [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + alpha, 1 - alpha],
    peak: [1 + alpha * g, -2 * c, 1 - alpha * g, 1 + alpha / g, 1 - alpha / g],
  }[kind];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/**
 * Gezupfte Saite: Die Schwingung läuft im Kreis und verliert bei jedem Umlauf etwas Kraft und Höhen. Abgedämpft mit dem Handballen verklingt sie sofort.
 * Frisch angeschlagen ist sie einen Hauch zu hoch. sings: Ton von unten angezogen und mit Vibrato
 */
function pluck(out, from, count, hz, rate, random, { muted, sings, strength = 1 }) {
  const period = rate / hz;
  const bright = muted ? 0.3 : 0.62;
  const delay = (1 - bright) / bright; // so viel verzögert der Höhenverlust
  const keep = 10 ** (-(muted ? 230 : 5) / 20 / hz);
  const line = new Float32Array(Math.ceil(period * 1.08) + 4);
  const size = line.length;
  const start = Math.round(period);
  const pick = Math.round(period * 0.13); // Hier trifft das Plektrum die Saite.
  let soft = 0;
  for (let i = 0; i < start; i++) {
    soft += ((i < pick ? 0.87 : -0.13) + 0.12 * random() - soft) * (muted ? 0.25 : 0.5);
    line[i] = soft * strength;
  }
  const release = 0.007 * rate;
  let loop = 0;
  let write = start % size;
  let stretch = 1;
  for (let i = 0; i < count; i++) {
    if (i % 64 === 0) {
      const t = i / rate;
      const cents = (muted ? 18 : 9) * Math.exp(-t * 14) + (sings ? -90 * Math.exp(-t * 32) + 22 * Math.min(1, Math.max(0, t - 0.16) * 5) * Math.sin(2 * Math.PI * 5.6 * t) : 0);
      stretch = 1 - cents * 0.000578;
    }
    let read = write - (period * stretch - delay);
    if (read < 0) read += size;
    const low = Math.floor(read);
    const next = low + 1 === size ? 0 : low + 1;
    loop += (line[low] + (read - low) * (line[next] - line[low]) - loop) * bright;
    line[write] = loop * keep;
    write = write + 1 === size ? 0 : write + 1;
    out[from + i] += loop * Math.min(1, (count - i) / release);
  }
}

/** Gitarre mit Röhrenverstärker und Box. Verzerrt wird mit doppelter Rate, sonst entstehen falsche Töne. */
function guitar(notes, length, rate, random, chord) {
  const { gain, tight, low, high } = BAND;
  const fine = rate * 2;
  const strings = new Float32Array(length * 2);
  for (const { at, hz, ms, muted, sings } of notes) {
    const late = 3 + 3 * random(); // ms, niemand spielt genau auf den Schlag
    const strength = (muted ? 0.85 : 1) * (1 + 0.1 * random());
    chord.forEach((ratio, k) => {
      const from = Math.round(((at + late + k * 2.5) * fine) / 1000);
      const count = Math.min(Math.round((ms * fine) / 1000), strings.length - from);
      pluck(strings, from, count, hz * ratio * (1 + 0.0012 * random()), fine, random, { muted, sings, strength });
    });
  }
  // Vor der Verzerrung schlanke Tiefen, sonst matscht es. Die Tiefen kommen danach aus der Box.
  const chain = [
    [filter('high', tight, fine), filter('peak', 720, fine, 0.7, 5)],
    [filter('low', 6500, fine), filter('high', 45, fine)],
    [filter('high', 62, fine), filter('peak', 118, fine, 1.1, low), filter('peak', 430, fine, 0.8, -4), filter('peak', 2500, fine, 1, high), filter('low', 4300, fine, 0.9), filter('low', 5000, fine, 0.6)],
  ];
  const through = (stage, v) => { for (const f of stage) v = f(v); return v; };
  const out = new Float32Array(length);
  for (let i = 0; i < strings.length; i++) {
    let v = Math.tanh(gain * through(chain[0], strings[i]) + 0.2) - 0.197; // Vorstufe, eine Halbwelle wird stärker gestaucht
    v = Math.tanh(2.4 * through(chain[1], v) - 0.15) + 0.149; // Endstufe
    v = through(chain[2], v);
    if (i % 2 === 0) out[i / 2] = v;
  }
  return out;
}

/** Bass eine Oktave unter der Gitarre. Leicht verzerrt hat er Obertöne, die auch kleine Lautsprecher wiedergeben. */
function bass(notes, length, rate, random) {
  const string = new Float32Array(length);
  for (const { at, hz, ms, muted } of notes) {
    const from = Math.round(((at + 2) * rate) / 1000);
    pluck(string, from, Math.min(Math.round((ms * rate) / 1000), length - from), hz / 2, rate, random, { muted: false, strength: muted ? 0.85 : 1 });
  }
  const chain = [filter('low', 1500, rate), filter('high', 30, rate), filter('peak', 85, rate, 0.8, 7), filter('peak', 750, rate, 1, 3)];
  return string.map((v) => { v = Math.tanh(3 * v); for (const f of chain) v = f(v); return v; });
}

function drums(first, last, length, rate, random, thump) {
  const out = new Float32Array(length);
  const hit = (at, seconds, fn) => {
    const from = Math.round((at * rate) / 1000);
    for (let i = 0; i < seconds * rate && from + i < length; i++) out[from + i] += fn(i / rate);
  };
  /** Trommelfell: Die Tonhöhe fällt nach dem Schlag schnell auf hz */
  const skin = (hz, drop, fall) => (t) => Math.sin(2 * Math.PI * (hz * t + (drop / fall) * (1 - Math.exp(-t * fall))));
  const kick = (at) => { const body = skin(50, 150, 34); hit(at, 0.4, (t) => thump * Math.tanh(1.6 * body(t)) * Math.exp(-t * 11) + 0.45 * random() * Math.exp(-t * 300)); };
  const tom = (at, hz) => { const body = skin(hz, hz * 0.7, 25); hit(at, 0.35, (t) => 0.9 * body(t) * Math.exp(-t * 11) + 0.2 * random() * Math.exp(-t * 200)); };
  const snare = (at, strength = 1) => {
    const gain = strength * (1 + 0.08 * random());
    const [body, wires] = [skin(185, 90, 50), filter('high', 1400, rate)];
    hit(at, 0.3, (t) => gain * (0.6 * body(t) * Math.exp(-t * 24) + 0.75 * wires(random()) * (Math.exp(-t * 17) + 0.25 * Math.exp(-t * 9))));
  };
  const metal = (at, gain, fall, seconds) => {
    const thin = filter('high', 6200, rate);
    const rings = [3170, 4210, 5380, 6890, 8130];
    hit(at, seconds, (t) => gain * thin(random() + 0.35 * rings.reduce((sum, hz) => sum + Math.sign(Math.sin(2 * Math.PI * hz * t)), 0)) * Math.exp(-t * fall));
  };
  for (const [step, kind, hz] of FILL) if (kind === 'tom') tom(step * STEP, hz); else snare(step * STEP, 0.7 + 0.1 * (step - 5));
  for (let bar = 0; bar < BARS; bar++) {
    const at = (step) => first + (bar * 16 + step) * STEP;
    const closing = bar === BARS - 1; // im letzten Takt gehen Trommel und Becken mit den zwei langen Akkorden
    for (const step of closing ? [0, 3, 6, 8, 12] : KICK) kick(at(step));
    for (const step of closing ? [4, 8, 12, 14, 15] : SNARE) snare(at(step));
    for (let step = 0; step < 16; step += 2) metal(at(step), step % 4 ? 0.1 : 0.16, 38, 0.12);
    if (bar % 2 === 0) metal(at(0), 0.26, 3.2, 1.2);
  }
  kick(last);
  snare(last);
  metal(last, 0.32, 2.2, 1.9);
  return out;
}
