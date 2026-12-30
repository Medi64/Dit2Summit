// Übersicht, erster Start und Hilfe. Jede Funktion gibt das Markup einer Seite zurück.
import { explain, infoPanel, pageTitle } from './info.js';
import { T } from './texte.js';
import { KIND } from './activator.js';
import { KARTE, ROUTE, SEITE, morseweg } from './karte.js';
import { NEEDED, GOAL_WEEKS, goalState, position, sendingBehind, firstMonday, fraction, monthLabels, practice, sum } from './plan.js';

export const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const WEEKS = 27; // sechs Monate und die laufende Woche

// ---- Übersicht ----

let path = null;
function point(f) {
  if (!path) { path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', ROUTE); }
  const { x, y } = path.getPointAtLength(f * path.getTotalLength());
  return [Math.round(x), Math.round(y)];
}

function map(profile, pos) {
  const { from, to } = profile;
  const label = (x, y, cls, text, anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${text}</text>`;
  const here = fraction(profile, pos);
  let marks = '';
  for (let w = from; w < to; w++) {
    const [x, y] = point((w - from) / (to - from));
    const now = !pos.done && w === pos.at;
    if (!now) marks += `<circle cx="${x}" cy="${y}" r="8" class="halt"/>`;
    if (w === from) marks += label(x, y + 42, 'kz', now ? T.start.heuteBei(w) : w);
    else marks += now ? label(x, y + 42, 'kw', T.start.heuteBei(w)) : label(x, y - 18, 'kw', w);
  }
  const [x, y] = point(here);
  if (!pos.done && pos.at === to) marks += label(x, y + 42, from === to ? 'kz' : 'kw', T.start.heute);
  marks += `<circle cx="${x}" cy="${y}" r="13" class="hier"/>`;
  return `<section class="kartenbild"><svg viewBox="0 0 1000 372" role="img" aria-label="${T.start.karte(from, to, pos)}">${KARTE}${morseweg()}
${pos.done ? '' : '<path d="M790 120L800 102L810 120Z" fill="var(--on)"/>'}${marks}${label(855, 106, 'kz', `${to} WPM`, 'start')}${label(985, 172, 'ka', T.start.zone, 'end')}</svg></section>`;
}

const bars = (items, height) => {
  const max = Math.max(1, ...items.map((i) => i.value));
  return `<div class="balken">${items.map((i) => `<div title="${i.tip}"><span>${i.top}</span><i data-an="${i.on ? 'ja' : 'nein'}" style="height:${Math.max(3, Math.round((i.value / max) * height))}px"></i>${i.below ? `<span>${i.below}</span>` : ''}</div>`).join('')}</div>`;
};

/** Glatte Grenzen für die Achse, mindestens drei Linien */
function range(values) {
  const step = [50, 100, 250, 500, 1000].find((s) => (Math.ceil(Math.max(...values) / s) - Math.floor(Math.min(...values) / s)) <= 4) ?? 1000;
  const lo = Math.floor(Math.min(...values) / step) * step;
  const hi = Math.max(lo + 2 * step, Math.ceil(Math.max(...values) / step) * step);
  return { lo, hi, ticks: Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step) };
}

function curve(sessions, quote, width, cls) {
  const values = sessions.map((s) => (quote ? Math.round(s.rate * 100) : s.points));
  const lowest = Math.min(...values);
  const base = lowest < 50 ? 0 : 50;
  const { lo, hi, ticks } = quote ? { lo: base, hi: 100, ticks: [base, (base + 100) / 2, 100] } : range(values);
  const unit = (v) => (quote ? T.prozent(v) : v);
  const y = (v) => Math.round(230 - ((v - lo) / (hi - lo)) * 200);
  const right = width - 10;
  const x = (i) => (values.length === 1 ? right - 25 : Math.round(75 + (i * (right - 100)) / (values.length - 1)));
  const last = values.length - 1;
  return `<svg class="${cls} verlaufsbild" viewBox="0 0 ${width} 270" role="img" aria-label="${T.fortschritt.titelVon(quote, values.length)}: ${values.map(unit).join(', ')}">
${ticks.map((t) => `<line x1="52" x2="${right}" y1="${y(t)}" y2="${y(t)}" class="gitter"/><text x="44" y="${y(t) + 5}" text-anchor="end" class="neben">${unit(t)}</text>`).join('')}
${quote ? `<line x1="52" x2="${right}" y1="${y(90)}" y2="${y(90)}" class="ziellinie"/><text x="56" y="${y(90) + 20}">${T.fortschritt.ziel}</text>` : ''}
<path d="M${values.map((v, i) => `${x(i)} ${y(v)}`).join('L')}" class="kurve"/>
${values.map((v, i) => `<g><title>${T.start.sessionTip(sessions[i])}</title><circle cx="${x(i)}" cy="${y(v)}" r="14" fill="transparent"/><circle cx="${x(i)}" cy="${y(v)}" r="6" class="punkt"/></g>`).join('')}
<text x="${right}" y="${y(values[last]) - 14}" text-anchor="end" class="wert">${quote ? unit(values[last]) : T.training.punkte(values[last])}</text>
${last ? `<text x="52" y="264" class="neben">${T.fortschritt.vor(last)}</text>` : ''}<text x="${right}" y="264" text-anchor="end" class="neben">${T.start.zuletzt}</text></svg>`;
}

/** Verlauf der letzten vollständigen Blöcke */
function history(sessions, measure) {
  const x = T.fortschritt;
  const complete = sessions.filter((s) => s.complete && s.type !== 'activator').slice(-12);
  const quote = measure === 'quote';
  return `<section class="karte fest"><div class="zeile"><h2>${complete.length ? x.titelVon(quote, complete.length) : x.verlauf}</h2><div class="opt" role="group" aria-label="${x.messwert}">${['quote', 'punkte'].map((k) => `<button data-messwert="${k}" aria-pressed="${measure === k}">${x[k]}</button>`).join('')}</div></div>
${complete.length ? `<p class="mut">${x.erklaerung(quote, complete.length)}</p>` + curve(complete, quote, 940, 'vb') + curve(complete, quote, 440, 'vs') : `<p class="mut">${x.leer}</p>`}</section>`;
}

/** Kalender der Übungszeit in den letzten sechs Monaten */
function calendar(weeks) {
  const x = T.fortschritt;
  const totals = weeks.map(sum);
  const total = sum(totals);
  const best = totals.lastIndexOf(Math.max(...totals));
  const most = Math.max(20, ...weeks.flat());
  const first = firstMonday(WEEKS);
  const day = (i, j) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7 * i + j);
  const months = monthLabels(WEEKS).map(([week, date]) => `<div class="monat" style="grid-column:${week + 2}">${x.monat(date)}</div>`).join('');
  const cells = T.tage.map((d, j) => `<div class="tag" style="grid-row:${j + 2}">${d}</div>` + weeks.map((w, i) => `<div title="${x.tag(day(i, j))}: ${T.start.minuten(w[j])}" class="zelle" style="grid-area:${j + 2}/${i + 2};opacity:${w[j] ? (0.25 + (w[j] / most) * 0.75).toFixed(2) : 0.07}"></div>`).join('')).join('');
  return `<section class="karte doppelt"><h2>${x.zeitraum(total)}</h2><div class="kalender" role="img" aria-label="${x.kalender(total)}">${months}${cells}</div><div class="paar mut klein"><span>${x.kraeftiger}</span><span>${x.vorWochen(0)}</span></div>
<p>${total ? x.tage(weeks.flat().filter(Boolean).length, x.vorWochen(WEEKS - 1 - best), totals[best]) : x.nochNicht}</p></section>`;
}

export function overview(profile, sessions, settings, measure) {
  const x = T.start;
  const pos = position(profile, sessions);
  const goal = goalState(profile, sessions);
  const missing = NEEDED - pos.streak.length;
  const next = pos.at < profile.to ? x.etappe(pos.at + 1) : x.zoneZiel;
  const steps = Array.from({ length: NEEDED }, (_, i) => {
    const rate = pos.streak[i];
    return `<div class="paar${rate === undefined ? ' mut' : ''}"><span>${x.session(i + 1)}</span>${rate === undefined ? `<span>${x.noetig}</span>` : `<b>${x.erreicht(rate)}</b>`}</div>`;
  }).join('');
  const weeks = practice(sessions, WEEKS);
  const week = weeks.at(-1);
  const activations = sessions.filter((s) => s.type === 'activator').slice(-5).reverse();
  return `<div class="zeile"><div><h1 class="titel">${x.gruss(new Date().getHours(), esc(profile.name || profile.call))}</h1><p>${pos.done ? x.amZiel(profile.to) : x.noch(missing, next)}</p><p class="lernziel" data-erreicht="${goal.reached ? 'ja' : 'nein'}">${x.lernziel(T.profil.ziele[profile.goal], profile.goal, goal, GOAL_WEEKS)}</p></div><button class="sign" data-zu="bereit">${x.training}</button></div>
<div class="karten stand">${map(profile, pos)}<section class="karte"><h2>${pos.done ? x.zielKarte : x.wegZu(next)}</h2>${pos.done ? `<p>${x.zielText}</p>${sendingBehind(profile, sessions, settings.keyWpm) ? `<p>${x.gebenFehlt(settings.keyWpm, profile.keyTo)}</p>` : ''}` : `<div class="liste">${steps}</div>${settings.wpm === pos.at ? '' : `<p>${x.anderesTempo(settings.wpm, pos.at)}</p>`}`}</section></div>
<div class="karten"><section class="karte"><h2>${x.woche(sum(week), profile.minutes)}</h2>${bars(week.map((m, i) => ({ value: m, top: m || '–', below: T.tage[i], on: m, tip: `${T.tage[i]}: ${x.minuten(m)}` })), 150)}</section>
${calendar(weeks)}</div>
${history(sessions, measure)}
<section class="karte fest aktivierungen"><h2>${x.aktivierungen}</h2>${activations.length ? `<div role="table" aria-label="${x.aktivierungen}">${activations.map((s) => `<div role="row"><b class="mono" role="cell">${esc(s.ref)}</b><span class="mut" role="cell">${x.datum(s.date)}</span><span class="urteil" data-ok="${s.success ? 'ja' : ''}" role="cell">${x.richtige(s)}</span><span class="s2s" role="cell">${s.s2s == null ? '–' : `${s.s2s} ${KIND[s.program]}`}</span><span role="cell">${T.training.punkte(s.points)}</span></div>`).join('')}</div>` : `<p class="mut">${x.keineAktivierung}</p>`}</section>`;
}

// ---- Profil und Lernplan ----

/** Name, Rufzeichen und Lernziel, beim ersten Start und in den Einstellungen */
export function profileFields(draft) {
  const x = T.profil;
  return `<div><label for="p-name">${explain(x.name, 'name')}</label><input id="p-name" class="fld" data-plan="name" autocomplete="off" maxlength="40" placeholder="${x.vorname}" value="${esc(draft.name)}"></div>
<div><label for="p-call">${explain(x.call, 'call')}</label><input id="p-call" class="fld mono" data-plan="call" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="15" placeholder="HB9ABC" value="${esc(draft.call)}"></div>
<div><label for="p-goal">${explain(x.ziel, 'goal')}</label><select id="p-goal" class="fld" data-plan="goal">${Object.entries(x.ziele).map(([k, g]) => `<option value="${k}"${k === draft.goal ? ' selected' : ''}>${g}</option>`).join('')}</select></div>`;
}

/** Tempo von und bis, Übungszeit */
export function planFields(draft) {
  const x = T.profil;
  const slider = (key, title, min, max, stepSize) => `<div><div class="paar"><label for="p-${key}">${explain(title, key)}</label><b data-plan-wert="${key}">${planLabel(key, draft)}</b></div><input type="range" id="p-${key}" data-plan="${key}" min="${min}" max="${max}" step="${stepSize}" value="${draft[key]}"></div>`;
  return `${slider('from', x.von, 10, 20, 1)}${slider('to', x.bis, 10, 20, 1)}${slider('keyTo', x.bisGeben, 10, 20, 1)}${slider('minutes', x.zeit, 30, 300, 10)}<p class="gross"><b data-plan-satz>${x.plan(draft.to - draft.from, draft.from)}</b></p>`;
}

/** Erster Start in vier Schritten. look und key kommen aus app.js. */
export function welcome(step, draft, { look, key }) {
  const x = T.profil;
  const content = [
    () => `<p class="gross">${x.lead}</p><div class="felder breit">${look()}</div><p class="mut klein">${x.spaeter}</p>`,
    () => `<div class="felder">${profileFields(draft)}</div>`,
    () => `<div class="felder breit">${key()}</div>`,
    () => `<div class="felder breit">${planFields(draft)}</div>`,
  ][step]();
  return `<aside class="seite">${SEITE}<div class="marke">${T.app}</div><ol class="schritte">${x.schritte.map((t, i) => `<li data-a="${i < step ? 'fertig' : i === step ? 'jetzt' : 'offen'}"${i === step ? ' aria-current="step"' : ''}><i></i>${t}</li>`).join('')}</ol></aside>
<main class="smain"><form data-form="profil">${step ? pageTitle(x.titel[step], x.schritte[step]) + infoPanel() : `<h1 class="titel" tabindex="-1">${x.titel[0]}</h1>`}${content}
<div class="knoepfe mitte"><button class="sign">${step < 3 ? x.weiter : x.los}</button>${step ? `<button type="button" class="btn" data-tu="zurueck">${x.zurueck}</button>` : ''}</div></form></main>`;
}

export const planLabel = (key, draft) => (key === 'minutes' ? T.start.minuten(draft.minutes) : `${draft[key]} WPM`);


// ---- Hilfe ----

export function codes(search) {
  const w = search.trim().toLowerCase();
  const found = T.hilfe.kuerzel.filter((pair) => pair.some((t) => t.toLowerCase().includes(w)));
  return `<p class="mut klein" role="status">${T.hilfe.treffer(found.length)}</p><div class="kzl">${found.map(([k, b]) => `<div><b class="mono">${k}</b><span>${b}</span></div>`).join('')}</div>`;
}

export function help(topic) {
  const h = T.hilfe;
  const text = topic === 'kurz'
    ? `<div class="zeile"><h2>${h.themen.kurz}</h2><div class="suche"><label for="su">${h.suchen}</label><input id="su" class="fld" data-suche autocomplete="off" spellcheck="false"></div></div><div data-kuerzel>${codes('')}</div>`
    : h.texte[topic];
  return `<h1 class="titel">${h.titel}</h1><div class="hilfe"><div class="themen" role="group" aria-label="${h.auswahl}">${Object.entries(h.themen).map(([k, t]) => `<button data-thema="${k}" aria-pressed="${k === topic}">${t}</button>`).join('')}</div><section class="txt">${text}</section></div>`;
}
