const KEY = 'cw-trainer';
export const UNLIMITED = { repetitions: 9, wait: 6 }; // letzte Stufe der Regler

/** Beim allerersten Start gilt die Sprache des Rechners, sonst Englisch. */
const systemLanguage = () => /^(de|fr)\b/i.exec(navigator.language)?.[1].toLowerCase() ?? 'en';

const DEFAULTS = {
  settings: { // wpm: Tempo beim Hören, keyWpm: Tempo beim Geben
    language: 'de', style: 'topo', theme: 'system', goats: 'an', // Berggeissen nach dem Training
    wpm: 15, keyWpm: 15, hz: 600, extraGap: 0, output: 'interface', sidetone: 5, callVolume: 5, coupled: false,
    key: 'paddle', iambic: 'B', swap: false,
    source: 'generiert', qsb: 'ohne', qrm: 'ohne', qrn: 'ohne', repetitions: 4, wait: 2, notes: 'feld', callKey: 'paddle', // Taste der Gegenstation
  },
  profile: null, // { name, call, goal, from, to, keyTo, minutes } nach dem ersten Start
  activator: { ref: '', portable: true, abroad: false, prefix: 'DL/', qsb: 'ohne', qrm: 'ohne', qrn: 'ohne', chaserKey: 'gemischt', names: true, pileup: 'kein', s2s: false },
  logbook: [],
  sessions: [],
  starts: 0, // so oft gestartet, danach wechseln sich die Szenen im Startbild ab
  errors: [], // letzte Fehler für den Support, siehe support.js: { date, text, times }
  bounces: { tip: [], ring: [], straight: [] }, // Prellen der letzten Tastendrücke in ms, siehe prellen.js
};

// Bis zum 27.12.2026 war das Lernziel eine Nummer, die ersten zwei sind seither zusammengefasst.
const OLD_GOALS = ['rufzeichen', 'rufzeichen', 'sota', 'pota', 'ueben'];

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) ?? {};
    if (typeof saved.profile?.goal === 'number') saved.profile.goal = OLD_GOALS[saved.profile.goal];
    // Bis zum 28.12.2026 galt ein Tempo und ein Zieltempo für beides.
    if (saved.profile) saved.profile.keyTo ??= saved.profile.to;
    // Bis zum 30.12.2026 konnten auch nur die Rufzeichen aus dem Rechner kommen.
    if (saved.settings?.output === 'rechner') saved.settings.output = 'interface';
    const keyWpm = saved.settings?.wpm ?? DEFAULTS.settings.keyWpm;
    const qrn = saved.settings?.qrn ?? DEFAULTS.activator.qrn; // galt bis dahin auch im Activator
    return { ...DEFAULTS, ...saved, settings: { ...DEFAULTS.settings, language: saved.profile ? 'de' : systemLanguage(), keyWpm, ...saved.settings }, activator: { ...DEFAULTS.activator, qrn, ...saved.activator } };
  } catch {
    const fresh = structuredClone(DEFAULTS);
    fresh.settings.language = systemLanguage();
    return fresh;
  }
}

export const store = read();

export const DETAILED = 200; // so viele Blöcke behalten die Einzelheiten zu jedem Rufzeichen

/** Entfernt die Einzelheiten älterer Blöcke. Punkte, Tempo, Dauer, Datum und Quote bleiben, Aktivierungen haben keine Einzelheiten. */
export function trim(sessions) {
  for (const old of sessions.filter((x) => x.type !== 'activator').slice(0, -DETAILED)) {
    delete old.results;
    delete old.open;
  }
}

let report = () => {};
/** fn(ok) läuft nach jedem Speichern. ok ist false, wenn es nicht gelungen ist, zum Beispiel weil der Speicher voll ist. */
export function onSave(fn) { report = fn; }

export function save() {
  trim(store.sessions);
  const text = JSON.stringify(store);
  let ok = true;
  try { localStorage.setItem(KEY, text); } catch { ok = false; }
  report(ok);
}
