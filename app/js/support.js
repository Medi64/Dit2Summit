// Angaben für den Support: Reiter «Version» in den Einstellungen, der Text zum Kopieren und die letzten Fehler.
// Name, Rufzeichen, Übungsdaten und Dateipfade kommen hier nie vor, denn Meldungen auf GitHub sind öffentlich.
import { store, save } from './store.js';
import { FIRMWARE } from './midi.js';

const KEEP = 5; // so viele Fehler bleiben gespeichert
let timer;

/** Merkt sich einen Fehler, immer auf Englisch. Wiederholt er sich, zählt times weiter. */
export function logError(text, keep = true) {
  const { name, call } = store.profile ?? {};
  let clean = String(text).replace(/(file:\/\/)?(\/(Users|home)\/|[A-Z]:\\Users\\)[^\s)]*/gi, '[path]');
  for (const own of [call, name]) if (own?.length > 2) clean = clean.replaceAll(own, '[…]');
  clean = clean.replace(/\s+/g, ' ').trim().slice(0, 240);
  const last = store.errors.at(-1);
  if (last?.text === clean) Object.assign(last, { date: Date.now(), times: last.times + 1 });
  else store.errors = [...store.errors, { date: Date.now(), text: clean, times: 1 }].slice(-KEEP);
  if (!keep) return;
  clearTimeout(timer);
  timer = setTimeout(save, 1000); // ein Fehler in jedem Bild soll nicht jedes Mal speichern
}

const FLASH = {
  anschluss: 'port cannot be opened', recht: 'no permission for the port', antwort: 'unexpected answer from the board', kontrolle: 'verification failed', mehrere: 'several boards in bootloader mode',
  keinBoot: 'bootloader did not appear', modell: 'board reports a 3.3 V model', datei: 'software file not readable', stumm: 'written, but the interface did not report back',
};
/** code: Ergebnis aus flashen.js oder flashfenster.js */
export const logFlashError = (code) => logError(`Loading the interface software failed: ${FLASH[code] ?? code}`);

/** Fängt alle Fehler ab, die sonst nur in der Konsole stünden */
export function watchErrors() {
  const file = (url) => url?.split('/').at(-1) ?? '';
  addEventListener('error', (e) => { if (e.message) logError(`${e.message}${e.filename ? ` (${file(e.filename)}:${e.lineno})` : ''}`); });
  addEventListener('unhandledrejection', ({ reason }) => {
    const place = /([\w-]+\.js):(\d+)/.exec(reason?.stack ?? '');
    logError(`${reason instanceof Error ? `${reason.name}: ${reason.message}` : reason}${place ? ` (${place[1]}:${place[2]})` : ''}`);
  });
}

/**
 * Alle Angaben in der Sprache t: [Titel, [[Bezeichnung, Wert], …]]
 * system: von der Hülle, im Browser null. device: das Interface. delay: Verzögerung des Seitentons in ms, null am Interface.
 */
export function details(t, { system, device, delay }) {
  const { settings: s, errors } = store;
  const [x, e, w] = [t.version, t.einstellungen, t.werte];
  const when = (d) => new Date(d).toLocaleString(t.lang, { dateStyle: 'medium', timeStyle: 'short' });
  const connected = device.status === 'verbunden';
  const paddle = s.key === 'paddle';
  return [
    [x.app, [
      [x.version, system?.version ?? x.entwicklung],
      ...(system?.built ? [[x.gebaut, new Date(`${system.built}T12:00`).toLocaleDateString(t.lang, { dateStyle: 'medium' })]] : []),
      [e.sprache, w[s.language]],
      [t.darstellung, `${w[s.style]}, ${w[s.theme]}`],
    ]],
    [x.interface, [
      [x.verbindung, x.status[device.status]],
      ...(connected ? [[x.software, x.stand(device.version, FIRMWARE)], [x.usb, device.input?.name || '?']] : []),
    ]],
    [x.rechner, system ? [[x.system, system.os], [x.prozessor, `${system.cpu} (${system.arch})`]] : [[x.browser, navigator.userAgent]]],
    [e.gruppen.taste, [
      [e.steckt, w[s.key]],
      ...(paddle ? [[e.modus, w[s.iambic]], [e.tausch, w[s.swap]]] : []),
    ]],
    [e.ton, [
      [e.hoehe, `${s.hz} Hz`],
      [e.ausgabe, w[s.output]],
      ...(delay === null ? [] : [[x.verzoegerung, delay ? x.geschaetzt(delay) : x.unbekannt]]),
      [e.mithoerton, s.sidetone],
      [e.rufzeichenton, s.callVolume],
      [x.gekoppelt, s.coupled ? t.activator.ja : t.activator.nein],
    ]],
    [e.tempo, [[e.hoeren, `${s.wpm} WPM`], [e.geben, `${s.keyWpm} WPM`], [e.farnsworth, s.extraGap ? e.punktlaengen(s.extraGap) : e.keiner]]],
    [e.stoerungen, [[e.qsb, w[s.qsb]], [e.qrm, w[s.qrm]], [e.qrn, w[s.qrn]]]],
    [x.fehler, [...errors].reverse().map(({ date, text, times }) => [when(date), times > 1 ? `${text} (${times}×)` : text])],
  ];
}

/** Dieselben Angaben als Text mit ausgerichteten Spalten. Die drei Striche oben und unten erhalten sie auf GitHub. */
export function supportText(en, state) {
  const now = new Date();
  const zone = -now.getTimezoneOffset();
  const offset = `UTC${zone < 0 ? '-' : '+'}${Math.floor(Math.abs(zone) / 60)}${zone % 60 ? `:${String(Math.abs(zone) % 60).padStart(2, '0')}` : ''}`;
  const groups = details(en, state);
  const width = Math.max(...groups.flatMap(([, rows]) => rows.map(([name]) => name.length))) + 2;
  const blocks = groups.map(([title, rows]) => [title.toUpperCase(), ...(rows.length ? rows.map(([name, value]) => `  ${name.padEnd(width)}${value}`) : [`  ${en.version.keine}`])].join('\n'));
  return ['```', `Dit2Summit details, ${now.toLocaleString(en.lang, { dateStyle: 'medium', timeStyle: 'short' })} (${offset})`, '', blocks.join('\n\n'), '```', ''].join('\n').replace(/[\u00a0\u202f]/g, ' ');
}
