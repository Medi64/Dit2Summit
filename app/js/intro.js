// Intro: sechs Stationen auf dem Weg vom Tal zum Gipfel. Marke, Route und Kamera bewegen sich gemeinsam über die Karte.
import { KARTE, ROUTE, morseweg } from './karte.js';
import { esc } from './seiten.js';
import { encode } from './morse.js';
import { SYMBOLE, closeButton } from './symbole.js';
import { T } from './texte.js';

const ZOOM = 2.2;
const TRAVEL = 1600; // ms von einer Station zur nächsten
const LAST = 5;

/** Morsezeichen, die der Reihe nach aufleuchten */
function morse(text) {
  let at = 5;
  const letters = [...text].map((char) => {
    if (char === ' ') { at += 4; return '<span class="luecke"></span>'; }
    const marks = [...encode(char)].map((e) => {
      const mark = `<i data-e="${e === '.' ? 'dit' : 'dah'}" style="--t:${at}"></i>`;
      at += e === '.' ? 2 : 4;
      return mark;
    }).join('');
    at += 2;
    return `<span><span>${marks}</span><b>${char}</b></span>`;
  }).join('');
  return `<div class="funkzeile" role="img" aria-label="${text}">${letters}</div>`;
}

const BILDER = [
  // Rufzeichen im Rauschen
  `<svg viewBox="0 0 220 80" aria-hidden="true" class="welle">${Array.from({ length: 36 }, (_, i) => {
    const signal = [6, 7, 8, 11, 14, 15, 16, 19, 25, 26, 27, 30].includes(i);
    const h = signal ? 58 : 8 + ((i * 7) % 11);
    return `<rect x="${4 + i * 6}" y="${40 - h / 2}" width="3.5" height="${h}" rx="1.7"${signal ? ' class="sig"' : ''} style="--t:${(i * 5) % 13}"/>`;
  }).join('')}</svg>`,
  // Morsetaste mit bewerteten Zeichen
  `<div class="tastbild" aria-hidden="true">${SYMBOLE.geben}<span>${[1, 3, 1, 3, 1].map((w, i) => `<i style="--w:${w};--t:${i}"></i>`).join('')}</span></div>`,
  // Etappen bis zum Zieltempo
  `<svg viewBox="0 0 220 80" aria-hidden="true" class="stufenbild">${[15, 16, 17, 18].map((wpm, i) => `<g style="--t:${i}"><rect x="${10 + i * 52}" y="${58 - i * 13}" width="44" height="${22 + i * 13}" rx="4"${i === 3 ? ' class="ziel"' : ''}/><text x="${32 + i * 52}" y="${52 - i * 13}" text-anchor="middle">${wpm}</text></g>`).join('')}</svg>`,
];

/** Beispiel für den «Tasten-Check», gezeichnet wie in den Einstellungen */
const PRELLBILD = `<svg viewBox="0 0 440 128" aria-hidden="true">${[0, 5, 10, 15].map((ms) => `<line x1="34" x2="436" y1="${118 - ms * 7}" y2="${118 - ms * 7}" class="${ms === 15 ? 'ziellinie' : 'gitter'}"/><text x="26" y="${123 - ms * 7}" text-anchor="end" class="neben">${ms}</text>`).join('')}
${[2, 1, 0, 3, 1, 6, 2, 0, 1, 4, 1, 0, 2, 9, 3, 1, 0, 2, 1, 5, 0, 1, 2, 1, 7, 2, 0, 1, 3, 1, 0, 2, 1].map((ms, i) => `<rect x="${38 + i * 12}" y="${ms ? 118 - ms * 7 : 116}" width="7" height="${ms ? ms * 7 : 2}" class="${ms ? 'balken' : 'sauber'}" style="--t:${i}"/>`).join('')}</svg>`;

/** @param {{app:HTMLElement, call:() => string|undefined, close:() => void}} host */
export function createIntro({ app, call, close }) {
  let x; // Texte in der Sprache, die beim Öffnen gilt
  const $ = (selector) => app.querySelector(selector);
  let station = 0;
  let place = 0; // Ort auf der Route, 0 bis 1
  let run = 0;

  const scenes = () => [
    `<div class="wennkarten">${x.wenn.map((t, i) => `<p style="--t:${i}">${t}</p>`).join('')}</div>`,
    `<div class="wennkarten">${x.koennen.map(([title, text], i) => `<div style="--t:${i}">${BILDER[i]}<h3>${title}</h3><p>${text}</p></div>`).join('')}</div>`,
    `<div class="checkbild"><figure><figcaption>${x.check.bild}</figcaption>${PRELLBILD}</figure><div><ul>${x.check.punkte.map((p) => `<li>${p}</li>`).join('')}</ul><button class="btn" data-zu="einstellungen" data-gruppe="taste" data-ziel="prellen">${x.check.zu}</button></div></div>`,
    `<div class="funkspruch">${x.qso(esc(call() || 'HB9ABC')).map(([who, text], i) => `<p data-wer="${who}" style="--t:${i}"><span>${x.wer[who]}</span><b class="mono">${text}</b></p>`).join('')}
<p class="geloggt" style="--t:5"><span>${x.log}</span><span class="kreise" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<i data-voll="${i ? 'nein' : 'ja'}">${i ? '' : '1'}</i>`).join('')}</span></p></div>`,
    `<div class="wennkarten vergleich">${x.vergleich.map(([name, text, points], i) => `<div style="--t:${i}"${points ? ' class="wir"' : ''}><h3>${name}</h3><p>${text}</p>${points ? `<ul>${points.map((p) => `<li>${p}</li>`).join('')}</ul>` : ''}</div>`).join('')}</div>`,
    `<div class="knoepfe"><button class="sign" data-zu="bereit">${x.los}</button><button class="btn" data-tu="introVonVorn">${x.nochmals}</button></div>`,
  ];

  function view() {
    x = T.intro;
    station = 0;
    place = 0;
    requestAnimationFrame(() => { draw(); $('[data-tu=introWeiter]')?.focus({ preventScroll: true }); });
    return `<header class="kopf">${closeButton('data-tu="introZu"', x.schliessen)}<h1>${T.nav.intro}</h1>
<nav class="stationen" aria-label="${x.stationen}">${x.szenen.map((s, i) => `<button data-tu="introStation" data-station="${i}" aria-label="${i + 1}: ${s.titel}" aria-current="${i ? 'false' : 'step'}"><i></i></button>`).join('')}</nav></header>
<div class="panorama"><svg viewBox="0 0 1000 372" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><mask id="begangen" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="372"><path d="${ROUTE}" class="begangen" pathLength="1" data-weg/></mask><g data-kamera>${KARTE}${morseweg(ROUTE, 'offen')}<g mask="url(#begangen)">${morseweg()}</g>
<g data-marke><circle class="puls" r="15"/><circle class="puls zwei" r="15"/><circle class="hier" r="7"/></g></g></svg></div>
<main class="szenen" aria-live="polite">${scenes().map((body, i) => `<section data-szene="${i}"${i ? ' hidden' : ''}>${morse(x.szenen[i].morse)}<h2>${x.szenen[i].titel}</h2><p class="lauftext">${x.szenen[i].text}</p>${body}</section>`).join('')}</main>
<footer class="introfuss"><button class="btn" data-tu="introZurueck" hidden>${x.zurueck}</button><button class="sign" data-tu="introWeiter">${x.weiter}</button></footer>`;
  }

  /** Setzt Marke, begangenen Weg und Ausschnitt der Karte für den aktuellen Ort */
  function draw() {
    const path = $('[data-weg]');
    if (!path) return false;
    const { x: px, y: py } = path.getPointAtLength(place * path.getTotalLength());
    path.style.strokeDasharray = `${place} 2`;
    $('[data-marke]').setAttribute('transform', `translate(${px} ${py})`);
    const shift = (size, at) => Math.min(0, Math.max(size * (1 - ZOOM), size / 2 - ZOOM * at));
    $('[data-kamera]').setAttribute('transform', `translate(${shift(1000, px)} ${shift(372, py)}) scale(${ZOOM})`);
    return true;
  }

  function show(next) {
    if (!$('.panorama') || next < 0 || next > LAST || next === station) return;
    open(next);
    scrollTo(0, 0);
    travel(next / LAST);
  }

  /** Zeigt eine Station, ohne die Karte zu bewegen */
  function open(next) {
    station = next;
    for (const el of app.querySelectorAll('[data-szene]')) el.hidden = Number(el.dataset.szene) !== next;
    app.querySelectorAll('[data-station]').forEach((el, i) => { el.setAttribute('aria-current', i === next ? 'step' : 'false'); el.dataset.war = i < next ? 'ja' : 'nein'; });
    $('.panorama').dataset.gipfel = next === LAST ? 'ja' : 'nein';
    $('[data-tu=introZurueck]').hidden = !next;
    $('[data-tu=introWeiter]').hidden = next === LAST;
    $(next === LAST ? '[data-szene] [data-zu=bereit]' : '[data-tu=introWeiter]').focus({ preventScroll: true });
  }

  function travel(to) {
    const id = ++run;
    const from = place;
    const start = performance.now();
    const length = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : TRAVEL;
    const frame = (now) => {
      if (id !== run) return;
      const t = length ? Math.min(1, Math.max(0, now - start) / length) : 1;
      place = from + (to - from) * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2);
      if (draw() && t < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  return {
    view,
    get station() { return station; },
    /** Nach «Zurück»: gleich wieder bei der Station, von der man kam */
    resume(at) { place = at / LAST; open(at); },
    actions: {
      introZu: () => close(),
      introWeiter: () => show(station + 1),
      introZurueck: () => show(station - 1),
      introVonVorn: () => show(0),
      introStation: (button) => show(Number(button.dataset.station)),
    },
    /** @returns {boolean} true, wenn die Taste zum Intro gehört */
    key(name) {
      const action = { ArrowRight: () => show(station + 1), ArrowLeft: () => show(station - 1), Escape: close }[name];
      action?.();
      return !!action;
    },
  };
}
