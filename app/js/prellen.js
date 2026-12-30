import { T } from './texte.js';

export const KEEP = 100; // Tastendrücke pro Kontakt
const MAX = 15; // ms, so lange wartet das Interface beim Paddle auf den nächsten Kontakt

/** Neue leere Aufzeichnung. Das Paddle hat zwei Kontakte, der Straight Key einen eigenen Verlauf. */
export const empty = () => ({ tip: [], ring: [], straight: [] });

/** Merkt sich den längsten Unterbruch eines Tastendrucks in ms */
export function record(bounces, contact, ms, key) {
  if (key === 'straight' && contact === 'ring') return false; // nicht verwendet
  const list = bounces[key === 'straight' ? 'straight' : contact];
  list.push(ms);
  if (list.length > KEEP) list.splice(0, list.length - KEEP);
  return true;
}

/** min, mean und max gelten nur für Tastendrücke mit Prellen, sonst wäre das Minimum fast immer 0 */
export function summary(values) {
  const hits = values.filter((v) => v > 0);
  const stats = hits.length ? { min: Math.min(...hits), mean: Math.round(hits.reduce((a, b) => a + b, 0) / hits.length * 10) / 10, max: Math.max(...hits) } : null;
  return { count: values.length, bounced: hits.length, stats };
}

function chart(name, values, limit) {
  const x = T.prellen;
  const y = (ms) => 150 - (ms / MAX) * 130;
  const left = 40, slot = 4;
  const at = (i) => left + (KEEP - values.length + i) * slot; // der neuste steht rechts
  const right = left + KEEP * slot;
  const sum = summary(values);
  const text = x.stand(sum);
  const numbers = ['min', 'mean', 'max'].map((k) => [x[k], sum.stats ? `${sum.stats[k]} ms` : '–']);
  return `<figure class="prellbild"><figcaption><b>${name}</b><span class="mut klein">${text}</span></figcaption>
<dl class="prellwerte">${numbers.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
<svg class="verlaufsbild" viewBox="0 0 ${right + 4} 176" role="img" aria-label="${name}: ${text}. ${numbers.map((p) => p.join(' ')).join(', ')}">
${[0, 5, 10, 15].map((ms) => `<line x1="${left}" x2="${right}" y1="${y(ms)}" y2="${y(ms)}" class="${limit && ms === MAX ? 'ziellinie' : 'gitter'}"/><text x="${left - 8}" y="${y(ms) + 5}" text-anchor="end" class="neben">${ms}</text>`).join('')}
${values.map((v, i) => `<g><title>${x.druck(values.length - 1 - i, v)}</title><rect x="${at(i)}" y="20" width="${slot}" height="130" fill="transparent"/><rect x="${at(i) + 0.75}" y="${v ? y(v) : 148}" width="2.5" height="${v ? 150 - y(v) : 2}" class="${v ? 'balken' : 'sauber'}"/></g>`).join('')}
<text x="${left}" y="172" class="neben">${x.vorher}</text><text x="${right}" y="172" text-anchor="end" class="neben">${x.zuletzt}</text></svg></figure>`;
}

/** Karte in den Einstellungen. hint: Hinweis, falls das Interface nichts meldet */
export function bounceCard(bounces, { key, swap }, hint, title, info) {
  const x = T.prellen;
  const paddle = key === 'paddle';
  const parts = paddle ? [[swap ? x.strich : x.punkt, bounces.tip], [swap ? x.punkt : x.strich, bounces.ring]] : [[x.straight, bounces.straight]];
  const any = parts.some(([, values]) => values.length);
  return `<div class="zeile">${title}${any ? `<button class="btn" data-tu="prellenNeu">${x.neu}</button>` : ''}</div><p class="unterzeile">${x.unterzeile}</p>${info}
${hint ? `<p class="mut klein">${hint}</p>` : ''}${any ? `<div class="prellbilder">${parts.map(([name, values]) => chart(name, values, paddle)).join('')}</div><p class="mut klein">${paddle ? x.erklaerung : x.erklaerungStraight}</p>` : hint ? '' : `<p class="mut klein">${x.leer}</p>`}`;
}
