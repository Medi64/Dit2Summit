// Der Jodler der Berggeiss im Startbild: «Ho-la-di-ri-di-o-ho-la-ri-o!»
// Eine berechnete Stimme singt ihn, immer über den Rechner. Das Interface kann nur Töne, keine Silben.

// Je Silbe: [Silbe, Tonhöhe in Hz, Länge in ms, Betonung]. Die Längen sind absichtlich ungleich, wie beim Singen.
export const SONG = [
  ['ho', 160, 370, 0.9], ['la', 200, 245, 0.8], ['di', 320, 215, 0.85], ['ri', 400, 325, 1], ['di', 320, 205, 0.8],
  ['o', 240, 330, 0.9], ['ho', 160, 290, 0.8], ['la', 200, 235, 0.85], ['ri', 400, 390, 1], ['o', 320, 980, 0.95],
];
export const LENGTH = SONG.reduce((sum, [, , length]) => sum + length, 0); // ms, ohne den Hall danach

/** pitch: Tonhöhe, 1 wie in SONG. mouth: Resonanzen, grösser heisst kleinerer Kopf. room: Anteil Hall, echo: Anteil Echo vom Berg gegenüber. */
const SINGER = { pitch: 1, mouth: 1, room: 0.22, echo: 0.45 };

const LEAD = 50; // ms
const BREAK = 280; // Hz, darüber singt sie mit der Kopfstimme

// Resonanzen von Mund und Rachen je Laut in Hz
const MOUTH = {
  o: [440, 830, 2550, 3300, 4200], a: [740, 1230, 2600, 3400, 4300], i: [300, 2250, 2850, 3400, 4400],
  l: [360, 1200, 2700, 3400, 4300], d: [280, 1800, 2700, 3500, 4400], r: [430, 1400, 2000, 3300, 4300],
};
const WIDTH = [70, 90, 130, 220, 300];

/** Laute einer Silbe: { ms, mouth, loud, breath }, der Vokal kommt zuletzt und füllt den Rest */
function sounds(syllable) {
  const [consonant, vowel] = [syllable.slice(0, -1), syllable.at(-1)];
  const list = [];
  const add = (ms, mouth, loud, breath = 0) => list.push({ ms, mouth: MOUTH[mouth], loud, breath });
  if (consonant === 'h') add(80, vowel, 0.05, 0.3);
  if (consonant === 'l') add(65, 'l', 0.45);
  if (consonant === 'r') { add(22, 'r', 0.15); add(24, 'r', 0.7); add(20, 'r', 0.2); } // gerolltes R: die Zunge schlägt zweimal an
  if (consonant === 'd') { add(42, 'd', 0.06); add(9, 'd', 0.3, 0.5); }
  add(0, vowel, 1);
  return list;
}

/** Berechnet den Jodler, rate: Werte pro Sekunde. Stimmlippen (Puls und Hauch), danach fünf Resonanzen hintereinander, danach Hall. */
export function yodel(rate, singer = {}) {
  const { pitch, mouth: size, room, echo } = { ...SINGER, ...singer };
  const out = new Float32Array(Math.ceil(((LEAD + LENGTH + (echo ? 1900 : 900)) * rate) / 1000));
  const plan = [];
  let at = LEAD;
  for (const [syllable, hz, length, accent] of SONG) {
    let t = at;
    for (const sound of sounds(syllable)) { plan.push({ ...sound, at: t, since: at, length, accent, note: 12 * Math.log2(hz * pitch), high: hz > BREAK }); t += sound.ms; }
    at += length;
  }
  const last = at;
  let seed = 7; // fester Zufall, so klingt jeder Start gleich
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741824 - 1; };
  const slow = (ms) => 1 - Math.exp(-1000 / (ms * rate));
  const [quick, move, sway, turn] = [slow(6), slow(11), slow(90), slow(16)];
  const shape = [...plan[0].mouth];
  const goal = [...plan[0].mouth];
  const y1 = [0, 0, 0, 0, 0];
  const y2 = [0, 0, 0, 0, 0];
  let [note, speed, loud, breath, head, k] = [plan[0].note - 2.5, 0, 0, 0, 0, 0]; // sie schleift den ersten Ton von unten an
  let [phase, wobble, drift, driftGoal, jitter, shimmer, soft, before, flip] = [0, 0, 0, 0, 0, 0, 0, 0, -1000];
  for (let n = 0; n < out.length; n++) {
    const ms = (n * 1000) / rate;
    if (ms > last + 120) break;
    while (k + 1 < plan.length && plan[k + 1].at <= ms) { if (plan[k + 1].high !== plan[k].high) flip = ms; k++; }
    const now = plan[k];
    const inside = ms - now.since;

    // Tonhöhe in Halbtönen: Sie gleitet zum nächsten Ton und schiesst leicht darüber hinaus. Beim Umschlag springt sie.
    const pull = 2 * Math.PI * (ms - flip < 90 ? 15 : 7);
    const target = now.note - (now.loud < 1 ? 0.35 : 0) - (ms > last - 110 ? 1.5 : 0);
    speed += ((target - note) * pull * pull - 1.45 * pull * speed) / rate;
    note += speed / rate;
    if (n % Math.round(rate / 12) === 0) driftGoal = random() * 0.22;
    drift += (driftGoal - drift) * sway;
    wobble += (5.4 + driftGoal) / rate;
    const swing = Math.min(1, Math.max(0, (inside - 190) / 260)) * (now.length > 300 ? 0.42 : 0.1); // Vibrato erst auf langen Tönen
    const hz = 2 ** ((note + drift + swing * Math.sin(2 * Math.PI * wobble)) / 12) * (1 + jitter);

    // Lautstärke: schwillt an und ab, beim Umschlag kurz schwächer und hauchiger
    const arc = 0.82 + 0.18 * Math.sin(Math.PI * Math.min(1, inside / now.length));
    const crack = Math.max(0, 1 - Math.abs(ms - flip - 14) / 22);
    const on = ms >= LEAD && ms < last ? 1 : 0;
    const fade = ms > last - 260 ? Math.max(0, (last - ms) / 260) ** 0.8 : 1;
    loud += (on * now.loud * now.accent * arc * fade * (1 - 0.6 * crack) - loud) * quick;
    breath += (on * (now.breath + 0.12 * crack) - breath) * quick;
    head += ((now.high ? 1 : 0) - head) * move;

    // Stimmlippen: In der Kopfstimme schliessen sie weicher und kürzer
    const step = hz / rate;
    phase += step;
    if (phase >= 1) { phase -= 1; jitter = random() * 0.005; shimmer = random() * 0.05; }
    const open = 0.58 + 0.2 * head;
    const x = phase / open;
    let pulse = x < 1 ? 2 * x - 3 * x * x : 0;
    const gap = (phase - open) / step; // geglättete Kante, sonst entstehen falsche Töne
    if (gap > -1 && gap < 0) pulse += (gap + 1) ** 2 / 2; else if (gap >= 0 && gap < 1) pulse -= (1 - gap) ** 2 / 2;
    const air = random() * (x < 1 ? 1 : 0.35);
    const tilt = (0.62 - 0.12 * head) * (48000 / rate);
    soft += (pulse * (1 + shimmer) * loud - soft) * Math.min(1, tilt);
    let y = soft + air * (breath * 0.5 + loud * (0.018 + 0.022 * head));

    const ease = now.loud < 1 ? move : turn;
    for (let i = 0; i < 5; i++) {
      goal[i] += (now.mouth[i] - goal[i]) * ease;
      shape[i] += (goal[i] - shape[i]) * ease;
      const centre = i ? shape[i] * size : Math.max(shape[0] * size, hz * 1.04); // Wer hoch singt, öffnet den Mund weiter
      const r = Math.exp((-Math.PI * (WIDTH[i] + (i ? 0 : Math.max(0, centre - shape[0] * size) * 1.6))) / rate);
      const b = 2 * r * Math.cos((2 * Math.PI * centre) / rate);
      y = (1 - b + r * r) * y + b * y1[i] - r * r * y2[i];
      y2[i] = y1[i]; y1[i] = y;
    }
    out[n] = y - before * 0.8; // Abstrahlung am Mund: hohe Anteile etwas stärker
    before = y;
  }
  return level(hall(out, rate, room, echo));
}

/** Raum um die Stimme: vier Rückwürfe mit Wiederholung und, wenn gewünscht, ein Echo vom Berg gegenüber */
function hall(dry, rate, room, echo) {
  const wet = new Float32Array(dry.length);
  for (const [ms, back] of [[29.7, 0.74], [37.1, 0.7], [41.1, 0.68], [43.7, 0.66]]) {
    const d = Math.round((ms * rate) / 1000);
    const line = new Float32Array(d);
    let dull = 0;
    for (let n = 0; n < dry.length; n++) {
      const v = line[n % d];
      dull += (v - dull) * 0.45;
      line[n % d] = dry[n] + dull * back;
      wet[n] += v / 4;
    }
  }
  const out = dry.map((v, n) => v + wet[n] * room * 2.2);
  if (!echo) return out;
  let dull = 0;
  const [far, farther] = [Math.round(0.52 * rate), Math.round(1.04 * rate)];
  for (let n = 0; n < out.length; n++) {
    dull += (((n >= far ? dry[n - far] + wet[n - far] : 0) + 0.4 * (n >= farther ? dry[n - farther] + wet[n - farther] : 0)) * echo - dull) * 0.2;
    out[n] += dull;
  }
  return out;
}

/** Bringt die Stimme auf eine feste Lautstärke. Spitzen werden weich begrenzt, sie bleiben unter 0,9. */
function level(sound) {
  let sum = 0;
  let count = 0;
  for (const v of sound) if (Math.abs(v) > 1e-4) { sum += v * v; count++; }
  const gain = 0.24 / Math.sqrt(sum / count);
  return sound.map((v) => 0.9 * Math.tanh((v * gain) / 0.9));
}
