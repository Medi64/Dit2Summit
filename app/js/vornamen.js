// Erfundene Vornamen der Chaser, passend zum Land im Rufzeichen.
// Mindestens vier Buchstaben, ohne Umlaute, und am Ende nichts, was wie eine Übergabe klingt (K, SK, EE).
const NAMES = [
  [/^HB/, 'Martin Daniel Beat Reto Markus Christian Pascal Monika Nicole Peter'],
  [/^(D[A-R]|OE)/, 'Martin Thomas Peter Stefan Andreas Michael Wolfgang Bernd Klaus Ralf Sabine Petra'],
  [/^(F|ON|LX)/, 'Pierre Michel Alain Laurent Philippe Didier Sylvie Pascal'],
  [/^I/, 'Marco Paolo Giuseppe Luca Roberto Carlo Andrea Giulia'],
  [/^(EA|CT|PY|LU)/, 'Carlos Manuel Antonio Pedro Miguel Jorge Maria'],
  [/^(SP|SQ)/, 'Piotr Tomasz Pawel Adam Andrzej Ewelina'],
  [/^(OK|OM)/, 'Petr Pavel Jiri Milan Martin Jana'],
  [/^(OZ|SM|LA|OH|ES|YL|LY)/, 'Lars Anders Johan Nils Jens Kari Jonas Janis'],
  [/^PA/, 'Hans Peter Willem Pieter Johan Marieke'],
  [/^HA/, 'Laszlo Zoltan Gabor Istvan Katalin'],
  [/^(S5|9A|E7|YU|YO|LZ)/, 'Marko Ivan Goran Zoran Mihai Georgi Elena'],
  [/^SV/, 'Nikos Giorgos Yannis Maria'],
  [/^JA/, 'Hiroshi Kenji Takashi Yuki'],
];
const OTHERS = 'John David Peter Steve Paul James Robert Susan Karen'.split(' ');

export function firstName(call, random = Math.random) {
  const list = NAMES.find(([prefix]) => prefix.test(call))?.[1].split(' ') ?? OTHERS;
  return list[Math.floor(random() * list.length)];
}

/** Name, wie er sich morsen lässt: RENÉ wird zu RENE, JÜRG zu JUERG */
export const morseName = (name) => (name ?? '').trim().split(/\s+/)[0].toUpperCase()
  .replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').normalize('NFD').replace(/[^A-Z]/g, '');
