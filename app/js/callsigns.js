import { isSendable } from './morse.js';

// Präfix, Gewicht. # steht für eine Ziffer 0-9 (ohne Ausnahmen der einzelnen Länder).
const EUROPE = [
  ['HB9', 14], ['DL#', 10], ['DK#', 4], ['DJ#', 3], ['DF#', 3], ['DO#', 2], ['OE#', 7], ['F#', 7], ['G#', 4], ['M#', 3],
  ['GM#', 2], ['GW#', 2], ['EI#', 1], ['I#', 3], ['IK#', 3], ['IZ#', 3], ['IW#', 1], ['EA#', 6], ['CT#', 2], ['ON#', 3],
  ['PA#', 4], ['LX#', 1], ['OZ#', 2], ['SM#', 3], ['LA#', 2], ['OH#', 3], ['SP#', 5], ['SQ#', 2], ['OK#', 5], ['OM#', 3],
  ['HA#', 3], ['S5#', 4], ['9A#', 2], ['E7#', 1], ['YU#', 1], ['YO#', 2], ['LZ#', 2], ['SV#', 2], ['ES#', 1], ['YL#', 1], ['LY#', 1],
];
const WORLD = [['K#', 3], ['W#', 3], ['N#', 2], ['KD#', 1], ['VE#', 2], ['JA#', 2], ['VK#', 1], ['ZL#', 1], ['PY#', 1], ['LU#', 1], ['ZS#', 1], ['4X#', 1]];
const PREFIXES = [...EUROPE, ...WORLD];
const TOTAL = PREFIXES.reduce((sum, [, weight]) => sum + weight, 0);
// Nur bestimmte Ziffern sind in diesen Ländern üblich.
const DIGITS = { 'LX#': '1', 'S5#': '0123456789', 'E7#': '0123456789', 'EI#': '23456789', 'CT#': '1278', 'OM#': '012345678', 'YO#': '23456789' };
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function generateCallsign(random = Math.random) {
  const pick = (s) => s[Math.floor(random() * s.length)];
  let r = random() * TOTAL;
  const [prefix] = PREFIXES.find(([, weight]) => (r -= weight) < 0) ?? PREFIXES[0];
  const digits = DIGITS[prefix] ?? '0123456789';
  let suffix;
  do {
    const length = prefix === 'HB9' ? 3 : random() < 0.3 ? 2 : 3;
    suffix = Array.from({ length }, () => pick(LETTERS)).join('');
  } while (suffix === 'SOS' || (suffix.length === 3 && suffix[0] === 'Q'));
  const portable = random() < 0.05 ? '/P' : '';
  return prefix.replace('#', () => pick(digits)) + suffix + portable;
}

/** Rufzeichen für einen Block, ohne Wiederholung, solange die Quelle reicht */
export function buildBlock(size, logbook = null, random = Math.random) {
  if (logbook?.length) {
    const block = [];
    while (block.length < size) {
      const pool = [...logbook];
      while (pool.length && block.length < size) block.push(...pool.splice(Math.floor(random() * pool.length), 1));
    }
    return block;
  }
  const block = new Set();
  while (block.size < size) block.add(generateCallsign(random));
  return [...block];
}

/** Liest die Rufzeichen aus einem ADIF-Logbuch, jedes nur einmal */
export function parseAdif(text) {
  const calls = new Set();
  const field = /<call:(\d+)(?::[^>]*)?>/gi;
  for (let m; (m = field.exec(text));) {
    const call = text.substr(field.lastIndex, Number(m[1])).trim().toUpperCase();
    if (call.length >= 3 && isSendable(call) && /^[A-Z0-9/]+$/.test(call)) calls.add(call);
  }
  return [...calls];
}
