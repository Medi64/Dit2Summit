// Kurze Szenen mit den zwei Berggeissen: drei im Startbild, abwechselnd, und drei nach dem Training.
// Alle spielen auf demselben Berg (logo.js). Haltungen und Bewegungen am Platz sind Klassen in style.css, Wege rechnet dieses Modul.
import { foldWithImages } from './falten.js';
import { logo } from './logo.js';
import { LENGTH, yodel } from './jodler.js';
import { BEAT, FINALE, PICKUP, PUFF, RIFF, band } from './riff.js';
import { canvas } from './klaenge.js';
import { schedule } from './morse.js';

export const OPENING = ['jodler', 'taste', 'salat'];

const ARRIVED = 3600; // ms, dann ist der rote Weg im Startbild oben angekommen
const RISE = 400; // ms, so lange stellen sich die Berggeissen auf die Hinterbeine
const LATE = 260; // ms, so viel später steht die zweite auf
const VIEW = 2000; // ms, so lange bleibt das Startbild nach der Pointe stehen
const NAH = '322 128 336 228'; // Ausschnitt nach dem Training

const INK = '#15211a';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// ---- Wege ----

/** Boden entlang des linken Grats und Neigung in Grad */
const GROUND = [[320, 291], [400, 291], [472, 263], [579, 228], [596, 221]];
function ground(x) {
  const i = Math.max(1, GROUND.findIndex(([to]) => to >= x));
  const [[x1, y1], [x2, y2]] = [GROUND[i - 1], GROUND[i]];
  return { y: y1 + ((x - x1) * (y2 - y1)) / (x2 - x1), slope: (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI };
}
/**
 * Stellt eine Geiss mit den Hinterhufen an die Stelle x. rechts: Sie schaut nach rechts. s: Grösse.
 * Gezeichnet ist sie bei 472/263, nach links schauend und um 11 Grad geneigt.
 */
function spot({ x, rechts = false, s = 1, y = ground(x).y, slope = ground(x).slope }) {
  return `translate(${(x - 472).toFixed(1)}px,${(y - 263).toFixed(1)}px) rotate(${(rechts ? slope - 11 : slope + 11).toFixed(1)}deg) scale(${rechts ? -s : s},${s})`;
}

/** Bühne einer Szene. Nach dem Überspringen löst sich keine Wartezeit mehr auf, die Szene bleibt einfach stehen. */
function createStage(picture, player, data) {
  const [white, brown] = picture.querySelectorAll('.da');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const never = new Promise(() => {});
  let began = performance.now();
  const stage = {
    picture, white, brown, data, over: false,
    $: (selector) => picture.querySelector(selector),
    async pause(ms) { await wait(ms); return stage.over ? never : undefined; },
    /** Wartet bis ms nach dem Beginn des Tons, so bleiben Bild und Ton zusammen. */
    until: (ms) => stage.pause(began + ms - performance.now()),
    /** sound: Promise mit [links, rechts], next und at für einen zweiten Teil. Chrome gibt den Ton erst nach einem Klick frei, dort bleibt es still. */
    async start(sound) {
      const sides = await Promise.race([sound, wait(1000)]);
      if (stage.over) return never;
      let delay = 0;
      try { if (sides) delay = player.sing(sides); } catch { /* ohne Ton weiter */ }
      sides?.next?.then((more) => { if (!stage.over) player.join(more, sides.at); }).catch(() => {});
      began = performance.now() + delay;
    },
    async animate(el, frames, ms, options) {
      el.animate(frames, { duration: still ? 1 : ms, fill: 'both', easing: 'ease-in-out', ...options });
      return stage.pause(ms);
    },
    /** Fährt mit der Kamera heran: x/y der Zeichnung kommt in die Mitte über dem Text, span Einheiten passen in die Breite. */
    look(x, y, span) {
      const svg = picture.querySelector('svg');
      const { a, e, f } = svg.getScreenCTM();
      const { width, height, left, top } = picture.getBoundingClientRect();
      const zoom = Math.max(1, Math.min(width, height * 1.25) / (span * a));
      const at = [e + x * a - left, f + y * a - top];
      return stage.animate(svg, [{ transformOrigin: '0 0', transform: 'none' }, { transformOrigin: '0 0', transform: `translate(${width / 2 - at[0] * zoom}px,${height * 0.42 - at[1] * zoom}px) scale(${zoom})` }], 1000);
    },
    place(goat, at) { goat.querySelector('.lauf').animate([{ transform: spot(at) }], { duration: 1, fill: 'both' }); goat.at = at; },
    /** Geht oder rennt zu einer neuen Stelle, dreht sich vorher um, wenn nötig. */
    async walk(goat, to, ms, how = 'geht', easing = 'ease-in-out') {
      const from = goat.at;
      goat.at = { ...from, ...to };
      const turned = { ...from, rechts: goat.at.rechts };
      goat.classList.add(how);
      const steps = 6; // folgt dem Boden
      const path = Array.from({ length: steps + 1 }, (_, i) => ({ transform: spot({ ...turned, x: from.x + ((goat.at.x - from.x) * i) / steps }), offset: 0.12 + (0.88 * i) / steps }));
      await stage.animate(goat.querySelector('.lauf'), [{ transform: spot(from), offset: 0 }, ...path], ms, { easing });
      goat.classList.remove(how);
    },
  };
  return stage;
}

const pose = ({ classList }, add = '', remove = '') => {
  classList.remove(...remove.split(' ').filter(Boolean));
  classList.add(...add.split(' ').filter(Boolean));
};

// ---- Requisiten ----

const P = (d, fill = 'none', width = 1.1, stroke = INK) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
const F = (d, fill) => `<path d="${d}" fill="${fill}"/>`;

const CLASH = [488, 231]; // Hier treffen sich die Hörner.
const GREETING = schedule('73', 24);
/** Funken der Hörner: Punkte als Sterne, Striche als Schweife, in einer Reihe wie auf einem Morsestreifen */
const sparks = () => {
  const unit = 0.112; // Breite pro ms
  const left = 463 - (GREETING.duration * unit) / 2;
  const star = 'M0 -5L1.5 -1.5L5 0L1.5 1.5L0 5L-1.5 1.5L-5 0L-1.5 -1.5Z';
  return GREETING.tones.map(({ start, length }) => {
    const x = left + (start + length / 2) * unit;
    const long = length > 100;
    const h = (length * unit) / 2 + 1.5;
    return `<g class="funke" data-x="${x.toFixed(1)}">${P(long ? `M${-h} 0Q0 -6.4 ${h} 0Q0 6.4 ${-h} 0Z` : star, '#f6c500')}</g>`;
  }).join('');
};
const burst = () => `<g class="blitz" style="transform-origin:${CLASH[0]}px ${CLASH[1]}px">${Array.from({ length: 11 }, (_, i) => {
  const a = (i / 11) * 2 * Math.PI;
  const [c, s, r] = [Math.cos(a), Math.sin(a), i % 2 ? 27 : 19];
  return P(`M${(CLASH[0] + 9 * c).toFixed(1)} ${(CLASH[1] + 9 * s).toFixed(1)}L${(CLASH[0] + r * c).toFixed(1)} ${(CLASH[1] + r * s).toFixed(1)}`, 'none', 4.4) + P(`M${(CLASH[0] + 9 * c).toFixed(1)} ${(CLASH[1] + 9 * s).toFixed(1)}L${(CLASH[0] + r * c).toFixed(1)} ${(CLASH[1] + r * s).toFixed(1)}`, 'none', 2.4, '#f6c500');
}).join('')}</g>`;

/** Angewinkeltes Vorderbein vor dem Kopf, nur beim Salutieren sichtbar */
const SALUTE = `<g class="arm">${[[INK, 11.4], ['#b8763d', 7.4]].map(([colour, width]) => P('M43 72L23 80L22 50', 'none', width, colour)).join('')}${P('M22.4 62L22 42', 'none', 7.4, '#40291d')}${P('M17.4 43L16.6 34H27.2L26.8 43Z', '#2a211c')}</g>`;

const POLE = 492;
const flag = (number) => `${P(`M${POLE} ${ground(POLE).y + 3}V136`, 'none', 4.6)}${P(`M${POLE} ${ground(POLE).y + 3}V136`, 'none', 2.4, '#d9e2da')}<circle cx="${POLE}" cy="134" r="3.2" fill="#f6c500" stroke="${INK}" stroke-width="1.1"/>
<g class="fahne"><g class="tuch" style="transform-origin:${POLE}px 160px">${P(`M${POLE + 1} 141C${POLE + 18} 135 ${POLE + 30} 148 ${POLE + 48} 142C${POLE + 56} 139 ${POLE + 62} 140 ${POLE + 68} 142L${POLE + 61} 160L${POLE + 68} 178C${POLE + 60} 176 ${POLE + 54} 176 ${POLE + 48} 178C${POLE + 30} 184 ${POLE + 18} 171 ${POLE + 1} 177Z`, '#c22f1b', 1.6)}
<text x="${POLE + 30}" y="166" text-anchor="middle"${String(number).length > 4 ? ' textLength="50" lengthAdjust="spacingAndGlyphs"' : ''} style="font:700 21px var(--titel);fill:#fffdf6">${number}</text></g></g>`;

const CHEESE = `${P('M0 0L15 -5.4Q19 -3 19 0V6.6H0Z', '#f6c500', 1.3)}${F('M.8 .6H18.4V2H.8Z', '#ffe98a')}<circle cx="6" cy="4.2" r="1.3" fill="#c79a00"/><circle cx="12.5" cy="3.9" r="1.7" fill="#c79a00"/><circle cx="11" cy="-1.9" r=".9" fill="#c79a00"/>`;
/** Kariertes Tuch mit Brot, Thermosflasche und Käse */
const picnic = () => {
  const [x, y] = [381, 286];
  const cloth = `M${x} ${y}L${x + 46} ${y - 4}L${x + 56} ${y + 8}L${x - 7} ${y + 13}Z`;
  const lines = [0.14, 0.38, 0.62, 0.86].map((f) => `M${x + 46 * f} ${y - 4 * f}L${x - 7 + 63 * f} ${y + 13 - 5 * f}`).join('') + `M${x - 2.6} ${y + 4.6}L${x + 49.6} ${y + 0.4}`;
  return `${P(cloth, '#fffdf6', 1.2)}<path d="${lines}" stroke="#c22f1b" stroke-width="3.2" opacity=".85" fill="none"/>${P(cloth, 'none', 1.2)}
${P(`M${x + 5} ${y - 16}H${x + 12}V${y}Q${x + 8.5} ${y + 2} ${x + 5} ${y}Z`, '#2f8f5b')}${P(`M${x + 5.6} ${y - 20}H${x + 11.4}V${y - 16}H${x + 5.6}Z`, '#d9e2da')}
${P(`M${x + 17} ${y + 3}Q${x + 16} ${y - 5} ${x + 23} ${y - 5}Q${x + 30} ${y - 5} ${x + 29} ${y + 3}Z`, '#b9783a')}${P(`M${x + 21} ${y - 3}l2 3M${x + 25} ${y - 3}l1.6 3`, 'none', 0.9)}
<g class="kaese" transform="translate(${x + 35} ${y - 1}) scale(.9)">${CHEESE}</g>`;
};

const KEY = [[441.8, 285.3, 1], [794.7, 232.9, 0.62]]; // Tasten der braunen und der hellen Geiss, der Knopf liegt unter dem Huf
const PEAK = { x: 814, y: 222, s: 0.6, slope: 0 }; // Nachbargipfel
const keyer = ([x, y, s], name) => `<g transform="translate(${x} ${y}) scale(${-s} ${s})">${P('M-13 0H15V4H-13Z', '#7a4b28', 1.2)}${P('M3 0V-5H7V0Z', '#d9b44a')}<g class="hebel ${name}">${P('M-9 -5.4H12V-3.4H-9Z', '#d9b44a')}${P('M-12 -8.6H-4V-5.6H-12Z', '#2a211c')}</g></g>`;
const call = (x, y, size, name) => `<text class="ruf ${name}" x="${x}" y="${y}" text-anchor="middle" style="font-size:${size}px"></text>`;

// ---- Szenen ----

/**
 * Berechnet Jodler und Riff in einem Worker, sonst würde das Startbild ruckeln. Geht das nicht, hier, und sonst bleibt es still.
 * Ergebnis ist der Jodler. Das Riff braucht viel länger, es kommt als Promise in next nach und beginnt bei at ms.
 */
const compose = (rate) => new Promise((done, fail) => {
  const worker = new Worker(new URL('./riffarbeiter.js', import.meta.url), { type: 'module' });
  const next = new Promise((later) => {
    let song = null;
    worker.onmessage = ({ data }) => {
      if (song) { worker.terminate(); later(data); return; }
      song = data;
      done(Object.assign(song, { at: PICKUP, next }));
    };
  });
  worker.onerror = fail;
  worker.postMessage(rate);
}).catch(() => Object.assign([yodel(rate)], { at: PICKUP, next: wait(0).then(() => band(rate)) }));

/** Töne einer Szene: length in ms, fill(Leinwand) trägt sie ein */
const effects = (length, fill) => (rate) => { const c = canvas(rate, length); fill(c); return c.sides; };

const CQ = schedule('CQ CQ', 22);
const REPLY = schedule('MEH', 20);
const SHAKE = 320; // ms, so lange dauert einmal Rütteln am Seil
const [CALLS, REPLIES] = [300, 300 + CQ.duration + 550]; // ms

export const SCENES = {
  /**
   * Ist der rote Weg oben, stellen sie sich auf die Hinterbeine und jodeln. Danach hüpfen sie im Takt des Riffs zweimal um den Gipfel,
   * landen zum Schlussakkord auf allen vieren und geniessen die Aussicht. In die Stille hinein furzt die erste.
   */
  jodler: {
    sound: compose,
    async play({ picture, brown, white, pause, until, start }, sound) {
      picture.style.setProperty('--schlag', `${BEAT}ms`);
      await pause(ARRIVED);
      pose(brown, 'steht');
      pause(LATE).then(() => pose(white, 'steht'));
      await pause(RISE);
      await start(sound);
      /** beats: So viele Schläge ist sie hinter der Musik. Mit einem halben Schlag Versatz hüpfen die zwei abwechselnd. */
      const perform = async (goat, beats) => {
        await until(beats ? LATE : 0);
        pose(goat, 'jodelt');
        await until(LENGTH - (beats ? LATE : 0)); // Der zweiten geht zuerst die Luft aus.
        pose(goat, '', 'jodelt');
        await until(PICKUP + (beats % 1) * BEAT);
        pose(goat, 'nickt'); // Auftakt des Schlagzeugs
        await until(RIFF + beats * BEAT);
        pose(goat, 'groovt');
        await until(FINALE + beats * BEAT);
        pose(goat, 'schaut', 'steht nickt groovt');
      };
      until(RIFF).then(() => picture.classList.add('riff')); // Die Radiowellen pulsieren mit.
      until(FINALE).then(() => picture.classList.remove('riff'));
      await Promise.all([perform(brown, 0), perform(white, 1.5)]);
      await until(PUFF);
      pose(brown, 'pupst');
      await pause(500);
      pose(white, 'staunt');
      await pause(VIEW);
    },
  },

  /** Die braune gibt mit dem Huf CQ, die helle antwortet vom Nachbargipfel. */
  taste: {
    vorn: () => keyer(KEY[0], 'a') + keyer(KEY[1], 'b') + call(424, 178, 30, 'a') + call(792, 160, 24, 'b'),
    sound: effects(REPLIES + REPLY.duration + 2600, (c) => {
      c.morse(CALLS, CQ.tones, 600, 0.3, -0.5);
      c.morse(REPLIES, REPLY.tones, 760, 0.2, 0.6);
      c.bleat(REPLIES + REPLY.duration + 450, { hz: 330, gain: 0.3, pan: -0.5 });
      c.bleat(REPLIES + REPLY.duration + 800, { hz: 450, gain: 0.22, pan: 0.6 });
    }),
    async play({ $, brown, white, place, pause, until, start, look }, sound) {
      place(white, PEAK);
      pose(brown, 'bereit');
      pose(white, 'bereit');
      await pause(ARRIVED + 700);
      await look(606, 190, 540);
      await start(sound);
      const send = async (goat, name, at, text, { tones }, wpm) => {
        let shown = 0;
        const ends = [...text].map((_, i) => schedule(text.slice(0, i + 1).trim(), wpm).duration);
        for (const { start: on, length } of tones) {
          await until(at + on);
          pose(goat, 'drueckt');
          $(`.hebel.${name}`).classList.add('unten');
          await until(at + on + length);
          pose(goat, '', 'drueckt');
          $(`.hebel.${name}`).classList.remove('unten');
          while (shown < text.length && ends[shown] <= on + length + 1) shown++;
          $(`.ruf.${name}`).textContent = text.slice(0, shown);
        }
      };
      await send(brown, 'a', CALLS, 'CQ CQ', CQ, 22);
      pose(brown, 'lauscht', 'bereit');
      await send(white, 'b', REPLIES, 'MEH', REPLY, 20);
      await pause(250);
      for (const goat of [brown, white]) pose(goat, 'steht huepft wedelt', 'bereit lauscht');
      await pause(BEAT * 4);
      for (const goat of [brown, white]) pose(goat, 'wedelt', 'steht huepft');
      await pause(900);
    },
  },

  /** Die helle rüttelt mit dem Huf am Abspannseil, der Mast wackelt. Die braune packt sie am Schwanz und zieht sie weg. */
  salat: {
    sound: effects(7600, (c) => {
      for (let t = SHAKE; t < 3500; t += SHAKE) c.creak(t, 0.16, 0.1);
      c.bleat(1750, { hz: 300, seconds: 0.7, up: 0.3, gain: 0.34, pan: -0.5 });
      c.bleat(3450, { hz: 520, seconds: 0.5, up: 0.4, gain: 0.26, pan: -0.2 });
      c.boing(3750);
      c.bleat(6000, { hz: 440, seconds: 0.45, gain: 0.2, pan: -0.4 });
    }),
    async play({ $, brown, white, place, walk, animate, pause, until, start, look }, sound) {
      const mast = $('.m');
      const sway = (degrees, ms, options) => animate(mast, degrees.map((d) => ({ transform: `skewX(${d}deg)` })), ms, options);
      const GRAB = 51; // So weit hinter der hellen steht die braune, wenn sie den Schwanz im Maul hat.
      place(brown, { x: 385 });
      place(white, { x: 510, rechts: true, s: 0.88 });
      await pause(ARRIVED + 700);
      await look(490, 196, 420);
      await start(sound);
      pose(white, 'steht wedelt');
      await until(SHAKE);
      pose(white, 'ruettelt');
      // Mit jedem Zug am Seil schwankt der Mast stärker.
      sway([0, ...Array.from({ length: 20 }, (_, i) => (i % 2 ? 1 : -1) * (0.5 + i * 0.09))], SHAKE * 10, { easing: 'linear' });
      await until(1500);
      pose(brown, 'glotzt');
      await walk(brown, { rechts: true }, 350, 'geht');
      await until(2400);
      await walk(brown, { x: 510 - GRAB }, 800, 'rennt');
      pose(brown, 'packt', 'glotzt');
      await until(3450);
      pose(white, 'glotzt gezogen', 'steht ruettelt wedelt');
      sway([2.2, -4.2, 3.2, -2.4, 1.7, -1.1, 0.7, -0.4, 0.2, 0], 1700, { easing: 'ease-out' });
      walk(brown, { x: 440 - GRAB }, 1700, 'geht');
      await walk(white, { x: 440 }, 1700, 'rutscht');
      await pause(150);
      pose(brown, '', 'packt');
      pose(white, '', 'gezogen');
      await walk(brown, { x: 340 }, 500, 'geht');
      await walk(white, { rechts: false }, 250, 'geht');
      pose(white, 'schaut', 'glotzt');
      pose(brown, 'blinzelt');
      await until(7700);
    },
  },

  /** Gipfelgruss: Sie stossen die Hörner zusammen, die Funken morsen 73. */
  gruss: {
    nah: true,
    text: (t, data) => [t.gruss, data.type === 'activator' ? t.aktivierung(data.ref) : t.quote(Math.round(data.rate * 100))],
    vorn: () => burst() + sparks(),
    sound: effects(4600, (c) => { c.horns(1150); c.morse(1300, GREETING.tones, 700, 0.26); }),
    async play({ $, picture, brown, white, place, walk, animate, pause, until, start }, sound) {
      place(brown, { x: 575 });
      place(white, { x: 402, rechts: true, s: 0.88 });
      await start(sound);
      await until(200);
      pose(brown, 'steht');
      await until(290);
      pose(white, 'steht');
      await until(780);
      pose(brown, 'stoesst', 'steht');
      pose(white, 'stoesst', 'steht');
      walk(brown, { x: 546 }, 370, 'rennt', 'cubic-bezier(.6,0,1,.7)');
      await walk(white, { x: 443 }, 370, 'rennt', 'cubic-bezier(.6,0,1,.7)');
      await until(1150);
      animate($('.blitz'), [{ opacity: 1, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1.25)', offset: 0.5 }, { opacity: 0, transform: 'scale(1.6)' }], 420, { easing: 'ease-out' });
      animate(picture.querySelector('svg'), [0, 5, -4, 2, 0].map((y) => ({ transform: `translateY(${y}px)` })), 260);
      const fly = async (el, { start: on }) => {
        await until(1300 + on);
        const x = Number(el.dataset.x);
        animate(el, [
          { opacity: 1, transform: `translate(${CLASH[0]}px,${CLASH[1]}px) scale(.3)` },
          { opacity: 1, transform: `translate(${(x + CLASH[0]) / 2}px,140px) scale(1.3)`, offset: 0.6 },
          { opacity: 1, transform: `translate(${x}px,152px) scale(1)` },
        ], 260, { easing: 'ease-out' });
      };
      const flying = Promise.all([...picture.querySelectorAll('.funke')].map((el, i) => fly(el, GREETING.tones[i])));
      walk(brown, { x: 552 }, 300, 'geht');
      await walk(white, { x: 437 }, 300, 'geht');
      await pause(150);
      pose(brown, 'wedelt', 'stoesst');
      pose(white, 'wedelt', 'stoesst');
      await flying;
      await pause(250);
      pose(brown, 'steht huepft');
      await pause(BEAT / 2);
      pose(white, 'steht huepft');
      await until(4500);
    },
  },

  /** Gipfelfahne: Die helle hisst eine Fahne mit der Bestleistung, die braune salutiert. */
  fahne: {
    nah: true,
    text: (t, data) => [t.fahne, t.punkte(data.points, data.type === 'activator')],
    hinten: (data) => flag(data.points),
    sound: effects(5000, (c) => {
      for (const t of [450, 800, 1150, 1500]) c.creak(t, 0.22, 0.1);
      c.fanfare(1950, [[0, 0, 130], [0, 160, 130], [0, 320, 130], [5, 480, 420], [4, 930, 200], [5, 1150, 200], [7, 1370, 200], [9, 1590, 1150]]);
    }),
    async play({ $, brown, white, place, animate, until, start }, sound) {
      place(brown, { x: 362, rechts: true });
      place(white, { x: 469, rechts: true, s: 0.88 });
      brown.querySelector('.haupt').insertAdjacentHTML('afterend', SALUTE);
      const cloth = $('.fahne');
      const height = (y) => ({ transform: `translateY(${y}px)` });
      animate(cloth, [height(74), height(74)], 1);
      await start(sound);
      await until(150);
      pose(white, 'steht');
      await until(450);
      pose(white, 'zieht');
      animate(cloth, [74, 55, 55, 36, 36, 17, 17, 0].map(height), 1400);
      await until(1900);
      pose(white, '', 'zieht');
      pose(brown, 'steht');
      await until(2350);
      pose(brown, 'salutiert');
      pose(white, 'wedelt', 'steht');
      await until(5000);
    },
  },

  /** Znüni: Beide machen Pause, die braune klaut der hellen den Käse. */
  znueni: {
    nah: true,
    text: (t, data) => [t.znueni, t.minuten(data.minutes)],
    vorn: picnic,
    sound: effects(5300, (c) => {
      for (const t of [250, 540, 830]) c.munch(t, -0.3);
      for (let t = 2350; t < 3500; t += 290) c.munch(t, 0.2);
      c.gulp(3800, 0.2);
      c.bleat(4050, { hz: 430, seconds: 0.75, up: 0.45, gain: 0.32, pan: -0.3 });
    }),
    async play({ $, brown, white, place, walk, until, start }, sound) {
      place(brown, { x: 487 });
      place(white, { x: 346, rechts: true, s: 0.88 });
      const cheese = $('.kaese');
      // Derselbe Käse nochmals im Maul der braunen
      brown.querySelector('.kiefer').insertAdjacentHTML('beforebegin', `<g class="beute" transform="translate(-3 29) rotate(14)">${CHEESE}</g>`);
      await start(sound);
      pose(white, 'kaut');
      await until(1000);
      pose(white, 'traeumt', 'kaut');
      await until(1350);
      walk(brown, { x: 471 }, 400);
      await until(1500);
      pose(brown, 'frisst');
      await until(1950);
      cheese.style.visibility = 'hidden';
      pose(brown, 'traegt');
      await until(2100);
      pose(brown, 'kaut wedelt', 'frisst');
      walk(brown, { x: 487 }, 400);
      await until(2900);
      pose(white, 'sucht', 'traeumt');
      await until(3800);
      pose(brown, 'traeumt', 'kaut wedelt traegt');
      pose(white, 'glotzt', 'sucht');
      await until(5200);
    },
  },
};

/** Zeigt eine Szene über der App. Ein Klick oder eine Taste überspringt sie. Gibt eine Funktion zurück, die dasselbe tut. */
export function playScene(name, { T, player, data = {} }, end) {
  const { nah, text, hinten, vorn, sound, play } = SCENES[name];
  const box = document.getElementById('logo') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'logo' }));
  const [titel, line] = text ? text(T.szenen, data) : [];
  box.innerHTML = `${logo({ bild: T.szenen.bild[name], titel, zeilen: line ? [line] : T.logo.zweck, nah, view: nah ? NAH : undefined, hinten: hinten?.(data), vorn: vorn?.(data) })}<button class="sign">${T.logoWeg}</button>`; // Der Klick gilt überall.
  if (!nah && /Linux/.test(navigator.userAgent) && !matchMedia('(prefers-reduced-motion:reduce)').matches) foldWithImages(box.querySelector('.lg'));
  const stage = createStage(box.querySelector('.lg'), player, data);
  const close = () => {
    if (stage.over) return;
    stage.over = true;
    removeEventListener('keydown', onKeydown, true);
    box.remove();
    end();
  };
  const skip = () => { if (!stage.over) player.stop(); close(); };
  const onKeydown = (e) => { e.preventDefault(); e.stopPropagation(); skip(); };
  addEventListener('keydown', onKeydown, true);
  box.addEventListener('click', skip);
  const ready = player.unlock().then(() => sound(player.ctx.sampleRate)).catch(() => null);
  play(stage, ready).then(close);
  return skip;
}
