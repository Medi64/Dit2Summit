const TABLE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---',
  K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-',
  U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '/': '-..-.', '?': '..--..', '=': '-...-', '+': '.-.-.',
};
const REVERSE = Object.fromEntries(Object.entries(TABLE).map(([c, m]) => [m, c]));

export const UNREADABLE = '*';
export const encode = (char) => TABLE[char];
export const decode = (elements) => REVERSE[elements] ?? UNREADABLE;
export const isSendable = (text) => text.length > 0 && [...text].every((c) => TABLE[c]);

/** Länge eines Punkts in Millisekunden */
export const ditMs = (wpm) => 1200 / wpm;

/**
 * Töne eines Texts als Liste von {start, length} in Millisekunden.
 * extraGap: zusätzlicher Abstand zwischen Zeichen in Punktlängen (Farnsworth)
 * swing: Unregelmässigkeit wie mit einem Straight Key, 0.12 heisst jede Länge und jeder Abstand bis 12 % daneben
 * slow: Teil des Texts, der 2 WPM langsamer kommt, zum Beispiel eine Referenz
 */
export function schedule(text, wpm, extraGap = 0, swing = 0, slow = '') {
  const slowFrom = new Set();
  for (let i = slow ? text.indexOf(slow) : -1; i >= 0; i = text.indexOf(slow, i + 1)) for (let k = 0; k < slow.length; k++) slowFrom.add(i + k);
  const about = (ms) => (swing ? ms * (1 + swing * (2 * Math.random() - 1)) : ms);
  const tones = [];
  let t = 0;
  for (const [i, char] of [...text].entries()) {
    const dit = ditMs(slowFrom.has(i) ? Math.max(4, wpm - 2) : wpm);
    if (char === ' ') { t += about((4 + extraGap) * dit); continue; }
    for (const el of TABLE[char]) {
      const length = about(el === '-' ? 3 * dit : dit);
      tones.push({ start: t, length });
      t += length + about(dit);
    }
    t += about((2 + extraGap) * dit);
  }
  const last = tones[tones.length - 1];
  return { tones, duration: last ? last.start + last.length : 0 };
}
