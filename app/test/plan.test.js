import test from 'node:test';
import assert from 'node:assert/strict';
import { position, fraction, practice, sum, goalState, sendingBehind, celebration, practisedToday, monthLabels } from '../js/plan.js';

const S = (wpm, rate, complete = true) => ({ wpm, rate, complete });
const plan = { from: 15, to: 18 };

test('Standort: Start, laufende Serie, Etappen, Ziel', () => {
  assert.deepEqual(position(plan, []), { at: 15, done: false, streak: [] });
  assert.deepEqual(position(plan, [S(15, 0.9), S(15, 0.95)]).streak, [0.9, 0.95]);
  const at16 = [S(15, 0.9), S(15, 0.95), S(15, 1)];
  assert.deepEqual(position(plan, at16), { at: 16, done: false, streak: [] });
  assert.deepEqual(position(plan, [...at16, S(16, 0.9)]).streak, [0.9]);
  assert.equal(position(plan, [S(18, 1), S(18, 1), S(18, 1)]).done, true);
});

test('Serie: Fehlversuch und Tempowechsel beginnen neu, Abbruch zählt nicht', () => {
  assert.deepEqual(position(plan, [S(15, 0.9), S(15, 0.5), S(15, 0.9)]).streak, [0.9]);
  assert.deepEqual(position(plan, [S(15, 0.9), S(14, 1), S(15, 0.9)]).streak, [0.9]);
  assert.equal(position(plan, [S(15, 0.9), S(15, 0, false), S(15, 0.9), S(15, 0.9)]).at, 16);
  assert.deepEqual(position(plan, [S(14, 1)]).streak, []);
});

test('Lage auf der Route', () => {
  assert.equal(fraction(plan, { at: 15 }), 0);
  assert.ok(fraction(plan, { at: 18 }) > fraction(plan, { at: 17 }) && fraction(plan, { at: 18 }) < 1);
  assert.equal(fraction(plan, { at: 18, done: true }), 1);
  assert.equal(fraction({ from: 18, to: 18 }, { at: 18 }), 0);
});

test('Übungszeit nach Wochen und Tagen', () => {
  const at = (d, min) => ({ date: new Date(2026, 11, d, 23, 50).toISOString(), duration: min * 60000 });
  const w = practice([at(27, 10), at(27, 5), at(21, 7), at(20, 3), { date: '2020-01-01T10:00:00Z', duration: 1e6 }], 12, new Date(2026, 11, 27, 9));
  assert.equal(w[11][6], 15);
  assert.equal(w[11][0], 7);
  assert.equal(w[10][6], 3);
  assert.equal(sum(w.flat()), 25);
  // Über die Zeitumstellung hinweg bleibt der Tag richtig
  const dst = practice([{ date: new Date(2026, 9, 24, 0, 5).toISOString(), duration: 60000 }], 12, new Date(2026, 10, 1, 12));
  assert.equal(dst[10][5], 1);
});

test('Lernziel SOTA und POTA: nur eine geschaffte Aktivierung der gewählten Art zählt', () => {
  const act = (program, success) => ({ type: 'activator', complete: true, success, program, date: '2026-12-01T10:00:00Z', duration: 60000 });
  const p = { from: 15, to: 18, minutes: 90 };
  assert.equal(goalState({ ...p, goal: 'sota' }, [act('SOTA', false), act('POTA', true)]).reached, false);
  assert.equal(goalState({ ...p, goal: 'pota' }, [act('SOTA', false), act('POTA', true)]).reached, true);
  assert.equal(goalState({ ...p, goal: 'rufzeichen' }, [act('SOTA', true), act('POTA', true)]).reached, false);
  assert.equal(goalState({ ...p, goal: 'sota' }, []).reached, false);
});

test('Lernziel Regelmässig üben: vier Wochen hintereinander, die laufende unterbricht nicht', () => {
  const today = new Date(2026, 11, 30, 12); // Mittwoch
  const p = { from: 15, to: 18, minutes: 90, goal: 'ueben' };
  const week = (ago, minutes) => ({ date: new Date(2026, 11, 28 - 7 * ago, 9).toISOString(), duration: minutes * 60000 });
  assert.deepEqual(goalState(p, [], today), { reached: false, weeks: 0 });
  assert.deepEqual(goalState(p, [3, 2, 1].map((w) => week(w, 90)), today), { reached: false, weeks: 3 });
  assert.deepEqual(goalState(p, [3, 2, 1].map((w) => week(w, 90)).concat(week(0, 90)), today), { reached: true, weeks: 4 });
  assert.deepEqual(goalState(p, [week(4, 90), week(3, 89), week(2, 90), week(1, 120)], today), { reached: false, weeks: 2 });
  assert.deepEqual(goalState(p, [20, 19, 18, 17].map((w) => week(w, 95)), today), { reached: true, weeks: 0 }); // früher geschafft bleibt geschafft
  // Sonntagabend und über die Zeitumstellung hinweg
  const late = (ago) => ({ date: new Date(2026, 10, 8 - 7 * ago, 23, 30).toISOString(), duration: 95 * 60000 });
  assert.equal(goalState(p, [0, 1, 2, 3].map(late), new Date(2026, 10, 9, 0, 5)).reached, true);
});

test('Hinweis, wenn das Geben noch unter dem erreichten Zieltempo liegt', () => {
  const profile = { from: 15, to: 16, keyTo: 14 };
  const done = [S(16, 0.9), S(16, 0.95), S(16, 1)];
  assert.equal(sendingBehind(profile, done, 12), true);
  assert.equal(sendingBehind(profile, done, 14), false);
  assert.equal(sendingBehind(profile, done.slice(1), 12), false);
});

test('Szene nach dem Training: Fahne vor Znüni vor Gruss', () => {
  const now = new Date(2026, 11, 30, 12);
  const B = (points, rate, { minutes = 5, complete = true, day = 30 } = {}) => ({ date: new Date(2026, 11, day, 10).toISOString(), points, rate, complete, duration: minutes * 60000 });
  const A = (points, success) => ({ type: 'activator', date: now.toISOString(), points, success, duration: 60000 });
  const scene = (...sessions) => celebration(sessions, now);
  assert.equal(scene(B(100, 0.9)), 'gruss');
  assert.equal(scene(B(100, 0.89)), null);
  assert.equal(scene(B(100, 1, { complete: false })), null);
  assert.equal(scene(A(100, true)), 'gruss');
  assert.equal(scene(A(100, false)), null);
  // Ein Rekord braucht drei frühere der gleichen Art und mehr Punkte als alle.
  assert.equal(scene(B(1, 1), B(2, 1), B(3, 1)), 'gruss');
  assert.equal(scene(B(1, 1), B(2, 1), B(3, 1), B(4, 0.7)), 'fahne');
  assert.equal(scene(B(1, 1), B(2, 1), B(4, 1), B(4, 1)), 'gruss');
  assert.equal(scene(B(1, 1), B(2, 1), B(3, 1), A(9, true)), 'gruss');
  assert.equal(scene(B(1, 1), B(2, 1), B(9, 1, { complete: false }), B(3, 1)), 'gruss');
  // Znüni nur einmal am Tag, Übungszeit von gestern zählt nicht.
  assert.equal(scene(B(9, 1, { minutes: 20 }), B(5, 0.5, { minutes: 10 })), 'znueni');
  assert.equal(scene(B(9, 1, { minutes: 30 }), B(5, 1)), 'gruss');
  assert.equal(scene(B(9, 1, { minutes: 29, day: 29 }), B(5, 1)), 'gruss');
  assert.equal(practisedToday([B(1, 1, { day: 29 }), B(1, 1), B(1, 1)], now), 10);
});

test('Kalender: Jeder Monat steht über der Woche mit seinem ersten Tag', () => {
  const labels = (...date) => monthLabels(27, new Date(...date)).map(([week, d]) => [week, d.getMonth() + 1]);
  // Mittwoch, 30.12.2026: Die erste Woche beginnt am 29.6., der 1.7. liegt darin.
  assert.deepEqual(labels(2026, 11, 30, 9), [[0, 7], [4, 8], [9, 9], [13, 10], [17, 11], [22, 12]]);
  assert.deepEqual(labels(2027, 0, 1, 9).at(-1), [26, 1]); // Ab Neujahr steht der Januar über derselben Woche.
  // Der angeschnittene Juli steht am Anfang, wenn der August weit genug weg ist.
  assert.deepEqual(labels(2027, 0, 5, 9), [[0, 7], [3, 8], [8, 9], [12, 10], [16, 11], [21, 12], [25, 1]]);
  assert.deepEqual(labels(2027, 0, 12, 9)[0], [2, 8]);
});
