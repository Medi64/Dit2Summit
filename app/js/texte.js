// Alle sichtbaren Texte in der gewählten Sprache. T wechselt mit setLanguage, darum T nie beim Laden eines Moduls auslesen.
import { DE } from './texte-de.js';
import { EN } from './texte-en.js';
import { FR } from './texte-fr.js';

export const LANGUAGES = { de: DE, en: EN, fr: FR };
export let T = DE;

/** Stellt die Sprache der Oberfläche um. Danach muss die Seite neu gezeichnet werden. */
export function setLanguage(language) {
  T = LANGUAGES[language] ?? DE;
  document.documentElement.lang = T.lang;
  window.huelle?.sprache(T.sprache); // Menüleiste der Mac-App
}
