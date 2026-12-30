// Prüft, dass jede Sprache dieselben Texte hat und dass keine deutschen übrig bleiben.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DE } from '../js/texte-de.js';
import { EN } from '../js/texte-en.js';
import { FR } from '../js/texte-fr.js';

/** Aufbau eines Texts: Namen der Felder, Länge der Listen, Zahl der Angaben bei Funktionen */
function shape(value) {
  if (Array.isArray(value)) return value.map(shape);
  if (typeof value === 'function') return `Funktion(${value.length})`;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]));
  return typeof value;
}

for (const T of [EN, FR]) test(`${T.sprache}: genau dieselben Texte wie Deutsch, in derselben Reihenfolge`, () => {
  assert.deepEqual(shape(T), shape(DE));
  const names = (value) => (value && typeof value === 'object' ? Object.entries(value).map(([k, v]) => [k, names(v)]) : 0);
  assert.deepEqual(names(T), names(DE));
});

for (const T of [EN, FR]) test(`${T.sprache}: Die Hilfe hat dieselben Kürzel, Links und Abschnitte wie auf Deutsch`, () => {
  assert.deepEqual(T.hilfe.kuerzel.map((k) => k[0]), DE.hilfe.kuerzel.map((k) => k[0]));
  for (const topic of Object.keys(DE.hilfe.texte)) {
    const tags = (text) => text.match(/<\/?(h2|h3|p|ol|li|div|button)[^>]*>/g);
    assert.deepEqual(tags(T.hilfe.texte[topic]), tags(DE.hilfe.texte[topic]), topic);
  }
});

/** Funktionen werden mit Beispielen aufgerufen, damit auch ihre Texte geprüft sind */
const GERMAN = {
  en: /[äöüßÄÖÜ«»]|\b(und|oder|der|das|dein|deine|nicht|mit|ohne|mittel|stark|Rufzeichen|Blöcke?|Taste|Tempo|Punkte?|undefined)\b/,
  fr: /[äöüßÄÖÜ]|\b(und|oder|der|das|dein|deine|nicht|mit|ohne|mittel|stark|the|and|your|with|Rufzeichen|Blöcke?|Taste|Tempo|Punkte?|undefined)\b/,
};
/** Zitierte Wörter, die auch auf Französisch so heissen: Lizenzhinweis und Sprachnamen */
const QUOTED = /<p lang="en"[^>]*>.*?<\/p>/g;
for (const T of [EN, FR]) test(`${T.sprache}: In den Texten steht nichts aus einer anderen Sprache`, () => {
  const s = { wpm: 15, keyWpm: 15, hz: 600, extraGap: 2, qsb: 'mittel', qrm: 'stark', qrn: 'leicht', ref: 'HB/BE-105', right: 3, logged: 4, points: 300, rate: 0.9, success: true };
  const found = [];
  const look = (value, name) => {
    if (typeof value === 'string') { if (GERMAN[T.sprache].test(value.replace(QUOTED, ''))) found.push(`${name}: ${value}`); }
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) look(v, `${name}.${k}`);
  };
  look(JSON.parse(JSON.stringify(T)), T.sprache);
  const { start, training, abschluss, activator, fortschritt } = T;
  look([
    T.bedingungen(s), start.lernziel('x', 'ueben', { weeks: 1 }, 4), start.richtige(s), start.sessionTip(s), start.gebenFehlt(12, 15), start.noch(2, start.etappe(16)), start.datum('2026-12-29'),
    training.timing({ knapp: 1, weit: 2, element: 1, unlesbar: 3 }), training.falschAnders('A', 'B'), training.timingFalsch('A', false),
    abschluss.timingText({ gut: 5, knapp: 1, weit: 2, element: 3 }), abschluss.zielText(15, 'mittel'), abschluss.zielWeiter('stark'), abschluss.quote(18, 20, 0.9),
    activator.zuletzt(s), activator.stimmen(1, 4, 'SOTA', 4), activator.mitPileup('chaos'), activator.zeit(5), activator.richtig(2),
    fortschritt.erklaerung(true, 4), fortschritt.erklaerung(false, 1), fortschritt.zeitraum(75), fortschritt.tage(3, 'This week', 40), fortschritt.vor(1),
  ], 'Aufruf');
  assert.deepEqual(found, []);
});

test('fr: Vor : ; ! ? % und in « » steht ein geschütztes Leerzeichen, Morsetext wie QRZ? ausgenommen', () => {
  const found = [];
  const look = (value) => {
    if (typeof value === 'string') { if (/ [:;!%»]|« |«[^\u00a0]|[^\u00a0]»|[a-zé][!?]/.test(value.replace(/<[^>]+>/g, '|'))) found.push(value); } else if (value && typeof value === 'object') Object.values(value).forEach(look);
  };
  look(JSON.parse(JSON.stringify(FR)));
  assert.deepEqual(found, []);
});
