// Läuft in der Seite, vor der App. Ersetzt Uhr, Zufall und Ton und spielt den Menschen an Taste und Kopfhörer.
// Eingesetzt von browser.js zusammen mit simulation.html. Das Ergebnis hängt nicht von der Geschwindigkeit des Rechners ab.
(() => {
  const { seed, saved } = window.__start;

  // ---- Uhr: Die Zeit läuft nur, wenn der Test sie vorstellt ----
  let now = 1000;
  let count = 0;
  const timers = new Map();
  const RealDate = Date;
  const began = RealDate.now() - now;
  performance.now = () => now;
  window.Date = class extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(began + now); }
    static now() { return began + now; }
  };
  const add = (fn, ms, every) => { timers.set(++count, { t: now + Math.max(0, Number(ms) || 0), fn, every }); return count; };
  window.setTimeout = (fn, ms, ...args) => add(() => fn(...args), ms);
  window.setInterval = (fn, ms, ...args) => add(() => fn(...args), ms, Math.max(1, ms));
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  const channel = new MessageChannel();
  /** Lässt alles laufen, was auf ein Promise wartet */
  const settle = () => new Promise((done) => { channel.port1.onmessage = done; channel.port2.postMessage(0); });
  async function step(limit) {
    let id = null;
    let first = null;
    for (const [k, timer] of timers) if (!first || timer.t < first.t) { id = k; first = timer; }
    if (!first || first.t > limit) { now = limit; return; }
    now = Math.max(now, first.t);
    if (first.every) first.t = now + first.every; else timers.delete(id);
    first.fn();
    await settle();
  }

  // ---- Zufall mit festem Beginn, damit jeder Lauf gleich ist ----
  let r = seed;
  Math.random = () => {
    r = (r + 0x6d2b79f5) | 0;
    let t = Math.imul(r ^ (r >>> 15), 1 | r);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  Object.defineProperty(navigator, 'language', { get: () => saved?.system ?? 'de-CH' });

  // Die Rufzeichen kommen in diesen Tests immer aus dem Interface. Spielt die App sie über den Rechner, fällt der Test um.
  // Nur den Seitenton gibt es auch hier: tones hält fest, wann er beginnt und endet, in ms.
  const tones = [];
  window.AudioContext = class {
    state = 'running';
    get currentTime() { return now / 1000; }
    resume() {}
    suspend() {}
    createOscillator() { return { frequency: { value: 0 }, connect: (x) => x, start() {} }; }
    createGain() {
      return { gain: { value: 0, setValueCurveAtTime(curve, t) { if (curve.at(-1)) tones.push({ from: t * 1000, level: curve.at(-1) }); else tones.at(-1).to = t * 1000; } }, connect: (x) => x };
    }
  };

  if (saved && !localStorage.getItem('cw-trainer')) localStorage.setItem('cw-trainer', JSON.stringify(saved));

  // ---- Interface: hält fest, wann welche Meldung gilt ----
  const sent = []; // { t, data }
  const midi = { 20: 15, 23: 0, 7: 0 }; // zuletzt eingestellte Werte
  const ditMs = () => 1200 / midi[20];

  const helper = window.pruef = {
    sent,
    tones,
    errors: [],
    mark: 0,
    get now() { return now; },
    get stored() { return JSON.parse(localStorage.getItem('cw-trainer')); },

    async ready() {
      const [output] = (await navigator.requestMIDIAccess()).outputs.values();
      const { send } = output;
      output.send = (data, t) => {
        if (output.state !== 'connected') return;
        sent.push({ t: Math.max(now, t ?? now), data: [...data] });
        if (data[0] === 0xb0) midi[data[1]] = data[2];
        send(data, t);
      };
      helper.encode = (await import('/js/morse.js')).encode;
      helper.decode = (await import('/js/morse.js')).decode;
    },

    async advance(ms) { const end = now + ms; while (now < end) await step(end); },

    /** Stellt die Zeit vor, bis die Bedingung stimmt. Gibt die vergangenen ms zurück, null nach max. */
    async until(condition, max) {
      const from = now;
      while (!condition()) { if (now - from >= max) return null; await step(from + max); }
      return now - from;
    },

    note(n, on) { window.cw.note(n, on); },

    /** Drückt einen Hebel des Paddles. Welches Element daraus wird, bestimmt wie am Interface «Punkt und Strich». */
    async lever(contact, ms) {
      const n = (contact === 'tip') === !midi[23] ? 60 : 61;
      helper.note(n, true);
      await helper.advance(ms);
      return () => helper.note(n, false);
    },

    /**
     * Gibt einen Text mit dem Tempo, das die App dem Interface zuletzt gemeldet hat.
     * gaps: { 2: 9 } macht vor dem Zeichen Nummer 2 einen Abstand von 9 Punktlängen. straight: mit dem Straight Key.
     */
    async key(text, { gaps = {}, straight = false } = {}) {
      const dit = ditMs();
      const events = [];
      let t = now + 5;
      let gap = 0;
      [...text].forEach((char, i) => {
        if (char === ' ') { gap = 7; return; }
        if (events.length) t += (gaps[i] ?? (gap || 3)) * dit;
        gap = 0;
        [...helper.encode(char)].forEach((el, k) => {
          if (k) t += dit;
          const n = straight ? 62 : el === '-' ? 61 : 60;
          events.push([t, n, true]);
          t += (el === '-' ? 3 : 1) * dit;
          events.push([t, n, false]);
        });
      });
      for (const [at, n, on] of events) window.setTimeout(() => helper.note(n, on), at - now);
      await helper.advance(t - now);
    },

    /** Hört ab mark am Kopfhörer mit: eine Sendung pro Eintrag, { voice, hz, from, to, levels, lengths, text, wpm } */
    heard(from = helper.mark) {
      const parts = [];
      const open = [];
      const running = [];
      const stop = (v, t) => { if (!running[v]) return; running[v].end = t; running[v] = null; };
      for (const { t, data: [state, n, value] } of [...sent].sort((a, b) => a.t - b.t)) {
        if (t > now) break;
        const v = n - 64;
        if (state === 0xb0 && n === 123) for (const k of [0, 1, 2]) stop(k, t);
        else if (state === 0xb0 && n >= 25 && n <= 27) { stop(n - 25, t); parts.push(open[n - 25] = { voice: n - 25, hz: value * 10, tones: [] }); }
        else if (state === 0x90 && v >= 0 && v < 3) { stop(v, t); open[v]?.tones.push(running[v] = { start: t, level: value }); }
        else if (state === 0x80 && v >= 0 && v < 3) stop(v, t);
      }
      return parts.filter((p) => p.tones.length && p.tones[0].start >= from).map(({ voice, hz, tones }) => {
        const length = (x) => (x.end ?? now) - x.start;
        const dit = 1200 / window.pruef.listenWpm;
        let text = '', code = '';
        tones.forEach((x, i) => {
          const pause = i ? x.start - tones[i - 1].end : 0;
          if (pause >= 2 * dit) { text += helper.decode(code); code = ''; }
          if (pause >= 5.3 * dit) text += ' ';
          code += length(x) >= 2 * dit ? '-' : '.';
        });
        const shortest = Math.min(...tones.map(length));
        return { voice, hz, from: tones[0].start, to: tones.at(-1).end ?? now, levels: tones.map((x) => x.level), lengths: tones.map(length), text: text + helper.decode(code), wpm: Math.round(1200 / shortest) };
      });
    },
    listenWpm: saved?.settings?.wpm ?? 15,
  };
  addEventListener('error', (e) => helper.errors.push(e.message));
  addEventListener('unhandledrejection', (e) => helper.errors.push(String(e.reason?.stack ?? e.reason)));
})();
