// Ein runder Info-Knopf pro Seite, neben dem Titel. Er klappt die Erklärungen zu allen Einstellungen der Seite auf.
// Die Einstellungen melden sich beim Zeichnen selbst mit explain(), die Texte stehen in T.einstellungen.info.
import { T } from './texte.js';

let isOpen = false;
let entries = new Map(); // Schlüssel: Titel, in der Reihenfolge auf der Seite

/** Eine neue Seite wird gezeichnet. Danach füllt fillInfo() die Erklärungen ein. */
export function startPage() { entries = new Map(); }

/** Nimmt die Einstellung in die Erklärungen der Seite auf und gibt den Titel zurück */
export function explain(title, key) {
  entries.set(key, title);
  return title;
}

/** Titel der Seite mit Info-Knopf. about sagt, worum es geht, falls es nicht der Titel ist. */
export const pageTitle = (title, about = title) => `<div class="infotitel"><h1 class="titel" tabindex="-1">${title}</h1><button type="button" class="info" data-info aria-controls="info" aria-label="${T.einstellungen.infoZu(about)}" title="${T.einstellungen.infoZu(about)}">i</button></div>`;

/** Platz für die Erklärungen */
export const infoPanel = () => '<dl class="infotext" id="info"></dl>';

const show = (page) => {
  page.querySelector('[data-info]').setAttribute('aria-expanded', isOpen);
  page.querySelector('#info').hidden = !isOpen;
};

export function fillInfo(page) {
  const panel = page.querySelector('#info');
  if (!panel) return;
  // Ein Text oder mehrere Paare [Begriff, Text]
  const lines = (text) => (typeof text === 'string' ? [['', text]] : text).map(([t, d]) => `<dd>${t ? `<b>${t}${t.endsWith('?') ? '' : ':'}</b> ` : ''}${d}</dd>`).join('');
  panel.innerHTML = [...entries].map(([key, title]) => `<div><dt>${title}</dt>${lines(T.einstellungen.info[key])}</div>`).join('');
  show(page);
}

export function toggleInfo(page) { isOpen = !isOpen; show(page); }
export function closeInfo() { isOpen = false; }
