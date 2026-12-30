const MAX_BONUS = 20;

/** Punkte pro Rufzeichen. Zeiten in ms, wait = Infinity ohne Bonus. */
export function score({ repetitions, wpm, reaction, wait }) {
  const bonus = Number.isFinite(wait) ? MAX_BONUS * Math.max(0, 1 - reaction / wait) : 0;
  return Math.max(0, Math.round((100 - 20 * repetitions) * wpm / 18 + bonus));
}

/** Anteil der Rufzeichen, die beim ersten Versuch richtig waren */
export const firstTryRate = (results) =>
  results.length ? results.filter((r) => r.state === 'gut').length / results.length : 0;

const LEVELS = ['ohne', 'mittel', 'stark'];
const level = (s) => Math.min(LEVELS.indexOf(s.qsb), LEVELS.indexOf(s.qrm));

/**
 * Empfehlung nach drei vollständigen Blöcken hintereinander mit mindestens 90 %.
 * Bis zum Zieltempo beim Hören das nächste Tempo, danach QSB und QRM im gleichen Tempo.
 */
export function recommend(sessions, goal) {
  const last = sessions.filter((s) => s.complete && s.type !== 'activator').slice(-3);
  if (last.length < 3 || last.some((s) => s.rate < 0.9)) return null;
  const { wpm } = last[2];
  if (last.some((s) => s.wpm !== wpm)) return null;
  if (wpm < goal) return { wpm: wpm + 1 };
  const reached = Math.min(...last.map(level));
  return reached >= 2 ? { wpm, done: true } : { wpm, qsb: LEVELS[reached + 1], qrm: LEVELS[reached + 1] };
}
