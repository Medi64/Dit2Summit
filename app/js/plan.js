// Stand im Lernplan und Übungszeit, berechnet aus den gespeicherten Sessions.
export const NEEDED = 3;
const GOOD = 0.9;
const DAY = 86400000;

/** Tempo erreicht: drei vollständige Sessions hintereinander mit mindestens 90 % bei diesem Tempo */
function reachedTempos(sessions) {
  const reached = new Set();
  let run = [];
  for (const s of sessions.filter((x) => x.complete && x.type !== 'activator')) {
    if (s.rate < GOOD) run = [];
    else run = run.length && run[0].wpm === s.wpm ? [...run, s] : [s];
    if (run.length >= NEEDED) reached.add(s.wpm);
  }
  return { reached, run };
}

/**
 * Standort auf der Route.
 * @returns {{at:number, done:boolean, streak:number[]}} Tempo der Etappe, Ziel erreicht, Quoten der zählenden Sessions
 */
export function position({ from, to }, sessions) {
  const { reached, run } = reachedTempos(sessions);
  const highest = Math.max(from - 1, ...reached);
  const at = Math.min(to, highest + 1);
  const counts = run.length && run[0].wpm === at && !reached.has(at);
  return { at, done: highest >= to, streak: counts ? run.map((s) => s.rate) : [] };
}

/** Das Ziel beim Hören ist erreicht, «Tempo Geben» liegt aber noch unter dem Ziel beim Geben. */
export const sendingBehind = (profile, sessions, keyWpm) => position(profile, sessions).done && keyWpm < profile.keyTo;

/** Lage auf der Route von 0 (Start) bis 1 (Aktivierungszone) */
export function fraction({ from, to }, { at, done }) {
  if (done) return 1;
  if (from === to) return 0;
  return at < to ? (at - from) / (to - from) : 1 - 0.35 / (to - from);
}

const midnight = (date) => { const d = new Date(date); d.setHours(0, 0, 0, 0); return d; };
const addDays = (date, n) => { const d = new Date(date); d.setDate(d.getDate() + n); return d; };

/** Montag der ersten von so vielen Wochen, die laufende zählt mit */
export const firstMonday = (weeks, today = new Date()) => addDays(midnight(today), -((today.getDay() + 6) % 7) - 7 * (weeks - 1));

/** Beschriftung der Monate über den Wochen: [Woche, Datum]. Ein Monat steht über der Woche mit seinem ersten Tag. */
export function monthLabels(weeks, today = new Date()) {
  const first = firstMonday(weeks, today);
  const labels = [];
  for (let week = 0; week < weeks; week++) {
    const sunday = addDays(first, 7 * week + 6);
    if (sunday.getDate() <= 7 && addDays(sunday, 1 - sunday.getDate()) <= today) labels.push([week, sunday]); // erst, wenn der Monat begonnen hat
  }
  if (labels[0][0] >= 3) labels.unshift([0, first]); // Der angeschnittene Monat am Anfang braucht genug Platz.
  return labels;
}

/** Übungszeit in Minuten pro Tag, eine Zeile pro Woche von Montag bis Sonntag, die laufende Woche zuletzt */
export function practice(sessions, weeks = 12, today = new Date()) {
  const first = firstMonday(weeks, today);
  const ms = Array.from({ length: weeks }, () => Array(7).fill(0));
  for (const s of sessions) {
    const day = Math.round((midnight(s.date) - first) / DAY); // gerundet wegen der Zeitumstellung
    if (day >= 0 && day < weeks * 7) ms[Math.floor(day / 7)][day % 7] += s.duration;
  }
  return ms.map((week) => week.map((t) => (t ? Math.max(1, Math.round(t / 60000)) : 0)));
}

export const sum = (list) => list.reduce((a, b) => a + b, 0);

export const GOAL_WEEKS = 4;

/**
 * Stand des gewählten Lernziels.
 * 'sota' und 'pota': eine geschaffte Aktivierung dieser Art. 'ueben': Wochenziel vier Wochen hintereinander.
 * 'rufzeichen': das Zieltempo.
 * @returns {{reached:boolean, weeks?:number}} weeks ist die laufende Serie. Eine angefangene Woche unterbricht sie nicht.
 */
export function goalState(profile, sessions, today = new Date()) {
  const { goal, minutes } = profile;
  if (goal === 'sota' || goal === 'pota') {
    return { reached: sessions.some((s) => s.type === 'activator' && s.success && s.program === goal.toUpperCase()) };
  }
  if (goal !== 'ueben') return { reached: position(profile, sessions).done };
  if (!sessions.length) return { reached: false, weeks: 0 };
  const oldest = Math.min(...sessions.map((s) => +new Date(s.date)));
  const count = Math.max(1, Math.ceil((today - oldest) / (7 * DAY)) + 1);
  let run = 0;
  let longest = 0;
  practice(sessions, count, today).forEach((week, i) => {
    if (sum(week) >= minutes) run++;
    else if (i < count - 1) run = 0;
    longest = Math.max(longest, run);
  });
  return { reached: longest >= GOAL_WEEKS, weeks: run };
}

const RECORD_AFTER = 3; // so viele geschaffte Blöcke oder Aktivierungen braucht es vorher, sonst wäre fast jeder Anfang ein Rekord
const BREAK_AFTER = 30; // Minuten Übungszeit an einem Tag, dann ist Znüni

export const practisedToday = (sessions, now = new Date()) => sum(sessions.filter((s) => +midnight(s.date) === +midnight(now)).map((s) => s.duration)) / 60000;

/**
 * Szene nach dem letzten Block oder der letzten Aktivierung, null wenn es nichts zu feiern gibt.
 * 'fahne': mehr Punkte als je zuvor. 'znueni': Die Übungszeit von heute hat damit 30 Minuten erreicht.
 * 'gruss': geschafft, also 90 % auf Anhieb wie im Lernplan oder eine erfolgreiche Aktivierung.
 */
export function celebration(sessions, now = new Date()) {
  const last = sessions.at(-1);
  const kind = (s) => s.type === 'activator';
  const counts = (s) => (kind(s) ? s.success : s.complete);
  const earlier = sessions.slice(0, -1).filter((s) => kind(s) === kind(last) && counts(s));
  if (counts(last) && earlier.length >= RECORD_AFTER && earlier.every((s) => s.points < last.points)) return 'fahne';
  if (practisedToday(sessions, now) >= BREAK_AFTER && practisedToday(sessions.slice(0, -1), now) < BREAK_AFTER) return 'znueni';
  return counts(last) && (kind(last) || last.rate >= GOOD) ? 'gruss' : null;
}
