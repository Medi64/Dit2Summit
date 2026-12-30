// Symbole für die zwei Schritte im Rufzeichen-Training. Der Text dazu bleibt für Vorleseprogramme erhalten.

const symbol = (lines) => `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${lines}</svg>`;

const KEY = '<path d="M4 42h40M8 25.5 43 18.5M12 17v7.5M12 35.5V41"/><rect x="4.5" y="9.5" width="15" height="7" rx="3.5" fill="currentColor"/><path d="M32 21.5 26.5 41h11z" fill="currentColor"/>';

export const SYMBOLE = {
  // Ohr mit Schallwellen
  hoeren: symbol('<path d="M17 19a11 11 0 0 1 22 0c0 9.5-9.5 10-9.5 17.5a6.2 6.2 0 0 1-11.8 2.7"/><path d="M22.5 19.5a5.5 5.5 0 0 1 11 0c0 4.5-5.5 4.5-5.5 9"/><path d="M11 13a14 14 0 0 0 0 12M5 9.5a22 22 0 0 0 0 19"/>'),
  // Morsetaste mit Strich, der nur ohne Verbindung zu sehen ist
  interface: symbol(`${KEY}<g class="strich"><path class="rand" d="M6 3 42 46"/><path d="M6 3 42 46"/></g>`),
  // Antenne: Links laufen die Wellen beim Empfangen hinein, rechts beim Senden hinaus
  antenne: symbol('<path d="M24 20v23M17 43h14"/><circle cx="24" cy="15" r="3.6" fill="currentColor"/><g class="rxw"><path d="M16.5 9a10 10 0 0 0 0 12"/><path d="M10.5 5a17 17 0 0 0 0 20"/><path d="M4.5 1.5a24 24 0 0 0 0 27"/></g><g class="txw"><path d="M31.5 9a10 10 0 0 1 0 12"/><path d="M37.5 5a17 17 0 0 1 0 20"/><path d="M43.5 1.5a24 24 0 0 1 0 27"/></g>'),
  // Zahnrad
  einstellungen: symbol('<path d="M20.0 9.0L20.8 3.8L27.2 3.8L28.0 9.0L31.8 10.6L36.0 7.4L40.6 12.0L37.4 16.2L39.0 20.0L44.2 20.8L44.2 27.2L39.0 28.0L37.4 31.7L40.6 36.0L36.0 40.6L31.8 37.4L28.0 39.0L27.2 44.2L20.8 44.2L20.0 39.0L16.2 37.4L12.0 40.6L7.4 36.0L10.6 31.8L9.0 28.0L3.8 27.2L3.8 20.8L9.0 20.0L10.6 16.2L7.4 12.0L12.0 7.4L16.2 10.6Z"/><circle cx="24" cy="24" r="6.5"/>'),
  // Zwei Kettenglieder, der Bügel dazwischen ist nur gekoppelt zu sehen
  kette: symbol('<path d="M12 18v-3a12 12 0 0 1 24 0v3M12 30v3a12 12 0 0 0 24 0v-3"/><path class="buegel" d="M24 14v20"/>'),
  // Kreuz
  schliessen: symbol('<path d="M10 10 38 38M38 10 10 38"/>'),
  // Morsetaste von der Seite: Knopf, Hebel, Lager, Kontakt und Grundplatte
  geben: symbol(KEY),
};

/** Kreuz mit «Esc» oben links, überall gleich. to: was der Knopf auslöst, title: Text beim Zeigen und für Vorleseprogramme. */
export const closeButton = (to, title) => `<button class="btn zu" ${to} title="${title}" aria-label="${title}">${SYMBOLE.schliessen}<kbd class="kbd">Esc</kbd></button>`;
