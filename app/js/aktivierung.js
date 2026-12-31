// Bildschirme und Bedienung des SOTA/POTA-Activators. Die Regeln stehen in activator.js.
import { T } from './texte.js';
import { explain, infoPanel, pageTitle } from './info.js';
import { KARTE, morseweg } from './karte.js';
import { SYMBOLE, closeButton } from './symbole.js';
import { esc } from './seiten.js';
import { goalState } from './plan.js';
import { plainReference, spokenReference } from './referenzen.js';
import { Activation, GOAL, KIND, NAME_POINTS, SUCCESS_POINTS, activatorCall, evaluate, parseReference } from './activator.js';

const NEEDED = ['call', 'given', 'received']; // dazu mit S2S oder P2P die Referenz, sie darf leer sein
const clean = (text) => text.replace(/\s/g, '').toUpperCase();
const utc = () => new Date().toISOString().slice(11, 16);

/**
 * @param {object} host was die App bereitstellt: app, s, store, save, go, shell, status, volumes, clock,
 *   play(text, how, done), hush, unlock, updateSound, openDialog, isConnected, hasQuestion
 */
export function createActivator(host) {
  const { app, s, store, save, go, clock } = host;
  const a = store.activator;
  let x = T.activator; // die Vorbereitung holt sie neu, falls die Sprache gewechselt hat
  const $ = (selector) => app.querySelector(selector);
  let run = null;      // laufende Aktivierung
  let site = null;     // { program, ref, own } der laufenden oder letzten Aktivierung
  let log = [];
  let outcome = null;
  let closeEnding = null; // Rückfrage zu «Beenden» ist offen

  const fields = () => (a.s2s ? [...NEEDED, 'ref'] : NEEDED);
  const label = (name) => (name === 'ref' ? x.felder.ref(KIND[site.program]) : x.felder[name]);

  const place = () => {
    const found = parseReference(a.ref);
    const own = activatorCall(store.profile?.call, a);
    return found && own ? { ...found, own } : null;
  };

  // ---- Vorbereitung ----

  const row = (title, key, values) => `<div><span>${explain(title, key)}</span><div class="opt" role="group" aria-label="${title}" style="margin-top:6px">${values.map(([v, t]) => `<button type="button" data-akt="${key}" data-wert="${v}" aria-pressed="${a[key] === v}">${t}</button>`).join('')}</div></div>`;

  function describe() {
    const found = parseReference(a.ref);
    const home = activatorCall(store.profile?.call, { ...a, abroad: false });
    const own = activatorCall(store.profile?.call, a);
    const program = found?.program ?? 'SOTA';
    return {
      ready: !!found && !!own, home,
      tone: found ? 'ja' : a.ref.trim() ? 'nein' : '',
      message: found ? x.ziel(program, GOAL[program]) : a.ref.trim() ? x.formatFalsch : x.formatLeer,
      prefix: home && !own ? x.praefixFalsch : '',
      cq: own ? x.cq(program, own) : '–',
    };
  }

  function preparation() {
    x = T.activator;
    const levels = ['ohne', 'mittel', 'stark'].map((v) => [v, T.werte[v]]);
    const d = describe();
    return host.shell(`<form class="vorbereitung" data-form="activator"><div class="zeile"><div>${pageTitle(x.titel)}<p>${x.lead}</p></div><button class="sign" data-spotten${d.ready ? '' : ' hidden'}>${x.spotten}</button></div>${infoPanel()}
<div class="karten"><section class="karte"><h2>${x.standort}</h2>
<div><label for="ref">${explain(x.referenz, 'ref')}</label><input id="ref" class="fld mono gross" data-aktfeld="ref" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="14" value="${esc(a.ref)}"><p class="meld" data-ok="${d.tone}" role="status">${d.message}</p></div>
${row(x.portabel, 'portable', [[true, x.ja], [false, x.nein]])}${row(x.ausland, 'abroad', [[false, x.kein], [true, x.mitPraefix]])}
${a.abroad ? `<div><label for="pre">${explain(x.praefix, 'prefix')}</label><input id="pre" class="fld mono" data-aktfeld="prefix" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="5" value="${esc(a.prefix)}"><p class="meld" data-ok="nein" data-praefix role="status">${d.prefix}</p></div>` : ''}
${d.home ? `<div class="unten"><span>${x.beginn}</span><div class="funk" data-cq>${esc(d.cq)}</div></div>` : `<div class="unten"><p class="meld" data-ok="nein">${x.ohneRufzeichen}</p><button type="button" class="btn" data-zu="einstellungen" data-gruppe="profil">${x.profil}</button></div>`}</section>
<section class="karte"><h2>${x.band}</h2>${row(T.einstellungen.qsb, 'qsb', levels)}${row(T.einstellungen.qrm, 'qrm', levels)}${row(T.einstellungen.qrn, 'qrn', ['ohne', 'leicht'].map((v) => [v, T.werte[v]]))}${row(x.chaser, 'chaserKey', [['straight', T.werte.straight], ['paddle', x.paddles], ['gemischt', x.gemischt]])}${row(x.pileup, 'pileup', ['kein', '2', '4', 'chaos'].map((k) => [k, x.pileups[k]]))}${row(x.s2s, 's2s', [[true, x.ja], [false, x.nein]])}${row(x.vorname, 'names', [[true, x.anzeigen], [false, x.ohne]])}
<p class="mut klein unten">${x.tempo(s)} ${host.settingsLink('ton')}</p></section></div></form>`);
  }

  function showDescription() {
    const d = describe();
    const message = $('.meld');
    message.dataset.ok = d.tone;
    message.textContent = d.message;
    $('[data-spotten]').hidden = !d.ready;
    if ($('[data-cq]')) $('[data-cq]').textContent = d.cq;
    if ($('[data-praefix]')) $('[data-praefix]').textContent = d.prefix;
  }

  // ---- Spotten. Reine Animation, nichts verlässt den Rechner. ----

  function spotting() {
    const others = [['DL1AAA/P', 'DL/AL-001', '10.118', 3], ['PA2CCC/P', 'NL-0045', '7.032', 8]];
    const spot = ([call, ref, mhz, min], own) => `<div class="spot${own ? ' neu' : ''}"><b>${esc(call)}</b><b>${ref}</b><span>${mhz} MHz, CW</span><span>${own ? x.jetzt : x.vor(min)}</span></div>`;
    return `<header class="kopf">${closeButton('data-zu="activator"', T.profil.zurueck)}<h1>${x.spotTitel}</h1></header>
<main class="spotting"><svg class="spkarte" viewBox="0 0 1000 372" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${KARTE}${morseweg()}<g fill="none" stroke="var(--route)" stroke-width="3">${[0, 1, 2].map((d) => `<circle class="ring" cx="500" cy="186" r="440" style="animation-delay:${d}s"/>`).join('')}</g></svg>
<div class="spinhalt"><div class="tafel" role="img" aria-label="${x.spotliste}">${spot([site.own, site.ref, '14.062'], true)}${others.map((o) => spot(o)).join('')}</div>
<div class="spotschritte" aria-live="polite">${x.spotSchritte.map((t, i) => `<span style="animation-delay:${1.8 + 0.8 * i}s">${t}</span>`).join('')}</div>
<button class="sign" data-tu="cqRufen">${x.cqRufen}</button>
<p class="uebung">${x.keinSpot} <button class="link" data-tu="spotNochmals">${x.nochmalsAbspielen}</button></p></div></main>`;
  }

  // ---- Betrieb ----

  const field = (name) => `<label>${label(name)}<input class="fld" name="${name}" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="${{ call: 15, ref: 14 }[name] ?? 3}"></label>`;

  function operation() {
    return `<header class="kopf">${closeButton('data-tu="aktBeenden"', x.beenden)}<h1>${site.ref}</h1><span class="mut breit">${esc(site.own)}, ${T.bedingungen({ ...s, qsb: a.qsb, qrm: a.qrm, qrn: a.qrn })}${x.mitPileup(a.pileup)}${a.s2s ? `, ${KIND[site.program]}` : ''}</span><div class="zaehler" data-zaehler></div><div class="kopfr">${host.status()}</div></header>
<main class="zone2"><section class="feld geben" aria-label="${x.funk}"><h2 class="breit">${x.funk}</h2><div class="rxtx" role="img" data-band="still" aria-label="${x.bandlage.still}"><b class="rx">RX</b>${SYMBOLE.antenne}<b class="tx">TX</b></div>
<div class="sagt" aria-live="polite"><div class="ph"></div><div class="text mono"></div><p class="hinweis"></p></div>
${host.volumes(true)}<div class="spick breit"><span class="mut">${x.rueckfragen}</span><span class="mono">? AGN QRS${a.s2s ? ' REF? NR?' : ''}</span><span class="mut schluss">${x.schluss} <span class="mono">QRT</span></span></div></section>
<section class="feld log${a.s2s ? ' mitref' : ''}" aria-label="${x.log}"><h2 class="breit">${x.log}</h2><form data-form="log"><div class="ein"><div class="uhr">${x.utc}<time class="utc" data-uhr>${utc()}</time></div>${fields().map(field).join('')}</div>
<div class="zeile"><button class="btn">${x.speichern}<kbd class="kbd">Enter</kbd></button><span class="klein" role="status" data-logtext></span></div></form><div class="liste" tabindex="-1" data-liste></div></section></main>`;
  }

  function hint() {
    if (run.paused) return host.isConnected() ? '' : x.getrennt;
    if (run.hearing) return x.hinweis.hoeren;
    if (run.noReport) return x.hinweis.ohneRapport;
    if (run.nobody) return run.nobody === 's2s' ? x.hinweis.niemandS2s(KIND[site.program]) : x.hinweis.niemand;
    if (run.stage === 'gerufen' && !run.chaser) return x.hinweis.pileup;
    const other = run.stage !== 'frei' && run.chaser?.portable;
    if (other && (run.stage === 'rapport' || other.announced)) return portableHint();
    if (run.stage !== 'frei') return x.hinweis[run.stage];
    if (run.gaveUp) return x.hinweis.aufgegeben;
    if (run.unheard) return x.hinweis.unverstanden;
    if (run.qsos.length > log.length) return x.hinweis.loggen;
    return run.qsos.length ? (run.crowd.length ? x.hinweis.weiterPileup : x.hinweis.weiter) : x.hinweis.cq(x.cq(site.program, site.own));
  }

  /** Hinweise zu einer Station, die selbst aktiviert */
  function portableHint() {
    const h = x.hinweis.s2s;
    const kind = KIND[site.program];
    const { chaser, stage } = run;
    const own = `REF ${spokenReference(site.ref)} ${spokenReference(site.ref)}`;
    if (stage === 'gerufen') return run.waitsForRef ? h.referenzFehlt(own) : h.gerufen(kind, own);
    if (!chaser.hasRef && chaser.refAsks && !chaser.cfmAsked) return h.referenzFehlt(own);
    if (!chaser.hasRef && !chaser.refAsks) return h.dichtes(kind, own);
    return chaser.cfmAsked ? h.bestaetigung : h.rapport;
  }

  function update() {
    host.updateSound();
    if (!run || !$('.zone2')) return;
    const lamp = $('.rxtx');
    if (lamp.dataset.band !== run.band) { lamp.dataset.band = run.band; lamp.setAttribute('aria-label', x.bandlage[run.band]); }
    const title = run.paused ? T.training.pausiert[0] : T.training[run.phase][0];
    const head = $('.ph');
    if (head.title !== title) {
      head.title = title;
      head.innerHTML = run.paused ? esc(title) : `${SYMBOLE[run.phase]}<span class="nurlesen">${title}</span>`;
    }
    const text = $('.text');
    const shown = run.hearing && !run.fresh ? '' : `${esc(run.text)}${run.paused ? '' : '<span class="cursor" aria-hidden="true"></span>'}`;
    if (text.dataset.stand !== shown) { text.dataset.stand = shown; text.innerHTML = shown; text.scrollTop = text.scrollHeight; }
    const line = $('.hinweis');
    if (line.textContent !== hint()) line.textContent = hint();
  }

  function showLog() {
    const goal = GOAL[site.program];
    $('[data-zaehler]').innerHTML = `<span class="kreise" data-ziel="${site.program}" aria-hidden="true">${Array.from({ length: goal }, (_, i) => `<i data-voll="${i < log.length ? 'ja' : 'nein'}"${i === goal - 1 && log.length >= goal ? ' data-ende' : ''}>${i + 1}</i>`).join('')}</span><b>${x.geloggt(log.length)}</b>`;
    $('[data-liste]').innerHTML = log.map((q) => `<div class="qso"><span class="utc mut">${q.time}</span><b>${esc(q.call)}</b><span>${esc(q.given)}</span><span>${esc(q.received)}</span>${a.s2s ? `<span>${esc(q.ref)}</span>` : ''}</div>`).reverse().join('');
  }

  /** Laufende Uhr neben den Eingabefeldern. Ins Log kommt die Zeit beim Speichern. */
  function showTime() {
    const el = run && $('[data-uhr]');
    if (el && el.textContent !== utc()) el.textContent = utc();
  }

  /** Vorname, sobald im Log das Rufzeichen eines Chasers dieser Aktivierung steht */
  function nameLine() {
    const call = clean(inputs()[0].value);
    const name = call && run?.nameOf(call);
    return name ? x.dasIst(name, `${run.greeting} ${name.toUpperCase()}`) : '';
  }

  const inputs = () => fields().map((name) => $(`.log [name=${name}]`));

  const entry = ([call, given, received, ref = '']) => ({ call, given, received, ref: plainReference(ref), time: utc() });

  function saveQso() {
    const all = inputs();
    const values = all.map((i) => clean(i.value));
    const missing = values.findIndex((v, i) => !v && i < NEEDED.length);
    $('[data-logtext]').textContent = missing < 0 ? x.gespeichert : x.fehlt(x.felder[NEEDED[missing]]);
    if (missing >= 0) { run.typing(); return all[missing].focus(); }
    log.push(entry(values));
    for (const i of all) i.value = '';
    run.saved(log.length);
    showLog();
    update();
    all[0].focus();
  }

  async function begin() {
    await host.unlock();
    if (run || !site) return;
    host.hush();
    log = [];
    run = new Activation({
      own: site.own, wpm: s.wpm, keyWpm: s.keyWpm, hz: s.hz, extraGap: s.extraGap, chaserKey: a.chaserKey, names: a.names, pileup: a.pileup, s2s: a.s2s, program: site.program, ref: site.ref, userName: store.profile?.name, clock, stop: host.hush,
      play: (text, how, done) => host.play(text, { ...how, extraGap: s.extraGap, qsb: a.qsb, qrm: a.qrm, qrn: 'ohne' }, done),
      onChange: update, onQrt: finish,
    });
    go('betrieb');
    showLog();
    sync();
    update();
    inputs()[0].focus();
  }

  /** Pausiert, solange eine Rückfrage offen ist oder das Interface fehlt */
  function sync() { run?.setPaused(!!closeEnding || host.hasQuestion() || !host.isConnected()); }

  function askToEnd() {
    if (!run || closeEnding) return;
    const done = (then) => () => { closeEnding(); closeEnding = null; then(); };
    const empty = !run.qsos.length && !log.length && !openEntry();
    closeEnding = host.openDialog({
      title: x.endeTitel, texts: [empty ? x.endeLeer : x.endeText(log.length)], escape: 0,
      buttons: [{ text: x.weiterFunken, run: done(sync) }, { text: empty ? x.beenden : x.auswerten, run: done(() => run.finish()) }],
    });
    sync();
  }

  /** Ein vollständig ausgefüllter Eintrag geht nicht verloren, nur weil Enter fehlt. */
  function openEntry() {
    const values = inputs().map((i) => clean(i.value));
    return values.slice(0, NEEDED.length).every(Boolean) ? entry(values) : null;
  }

  function finish() {
    const open = openEntry();
    if (open) log.push(open);
    const { qsos, duration } = run;
    run = null;
    host.updateSound();
    if (!qsos.length && !log.length) return go('activator');
    outcome = { ...evaluate({ log, qsos, wpm: s.wpm, program: site.program }), duration, wpm: s.wpm, keyWpm: s.keyWpm, extraGap: s.extraGap, qsb: a.qsb, qrm: a.qrm, qrn: a.qrn, pileup: a.pileup, s2s: a.s2s };
    const goal = store.profile?.goal;
    const before = goalState(store.profile, store.sessions).reached;
    store.sessions.push({
      type: 'activator', date: new Date().toISOString(), wpm: s.wpm, qsb: a.qsb, qrm: a.qrm, qrn: a.qrn, pileup: a.pileup, ref: site.ref, program: site.program,
      points: outcome.points, duration, complete: true, success: outcome.success, right: outcome.right, logged: log.length, s2s: a.s2s ? outcome.portable : null,
    });
    outcome.reachedGoal = !before && ['sota', 'pota'].includes(goal) && goalState(store.profile, store.sessions).reached ? goal : null;
    save();
    go('auswertung');
    host.celebrate();
  }

  // ---- Auswertung ----

  function verdict(e) {
    if (e.ok) return x.richtig(e.queries) + (e.named ? x.mitName(NAME_POINTS) : '');
    return `${x.falsch} ${e.errors.map((k) => x.fehler[k](e.qso, KIND[site.program])).join(' ')}`;
  }

  function evaluation() {
    const o = outcome;
    const head = `<div class="tab kopfz" role="row">${[x.utc, ...(o.s2s ? [...NEEDED, 'ref'] : NEEDED).map(label), x.pruefung, x.punkte].map((t) => `<span role="columnheader">${t}</span>`).join('')}</div>`;
    const rows = o.entries.map((e) => `<div class="tab" role="row"><span class="utc mut" role="cell">${e.time}</span><b class="mono" role="cell">${esc(e.call)}</b><span class="mono" role="cell">${esc(e.given)}</span><span class="mono" role="cell">${esc(e.received)}</span>${o.s2s ? `<span class="mono" role="cell">${esc(e.ref) || '–'}</span>` : ''}<span class="urteil" data-ok="${e.ok ? 'ja' : 'nein'}" role="cell">${esc(verdict(e))}</span><span role="cell">${e.points}</span></div>`).join('');
    return `<header class="kopf">${host.toTraining()}<h1>${x.beendet}</h1><span class="mut">${site.ref}, ${T.bedingungen(o)}${x.mitPileup(o.pileup)}${o.s2s ? `, ${KIND[site.program]}` : ''}</span></header>
<main class="ende"><section class="karte ergebnis"><svg aria-hidden="true" viewBox="430 0 440 240" preserveAspectRatio="xMaxYMid slice">${KARTE}${morseweg()}</svg><div class="blende"></div>
<div class="urteilstext"><h2>${o.success ? x.erfolg : x.keinErfolg}</h2><p>${x.stimmen(o.right, o.entries.length, site.program, o.goal)}</p><div class="total">${o.points} <small>${T.abschluss.punkte}</small></div>${o.success ? `<span class="mut">${x.zusammen(o.qsoPoints, SUCCESS_POINTS)}</span>` : ''}${o.reachedGoal ? `<b>${x.lernziel(T.profil.ziele[o.reachedGoal])}</b>` : ''}</div></section>
<section class="karte"><h2>${x.deinLog}</h2>${o.entries.length ? `<div role="table"${o.s2s ? ' class="mitref"' : ''} aria-label="${x.logMitPruefung}">${head}${rows}</div>` : `<p>${x.logLeer}</p>`}${o.missing.length ? `<p>${x.nichtGeloggt} <span class="mono">${o.missing.map(esc).join(', ')}</span></p>` : ''}</section>
<div class="zeile" style="justify-content:flex-start"><button class="sign" data-zu="activator">${x.nochmals}</button><span>${x.zeit(Math.max(1, Math.round(o.duration / 60000)))}</span></div></main>`;
  }

  // ---- Anbindung ----

  return {
    views: { activator: preparation, spotting, betrieb: operation, auswertung: evaluation },
    actions: { cqRufen: begin, spotNochmals: () => go('spotting'), aktBeenden: askToEnd },
    submit(form) {
      if (form === 'log') return saveQso();
      site = place();
      if (!site) return $('#ref').focus();
      a.ref = site.ref;
      save();
      go('spotting');
      $('.spotting .sign').focus({ preventScroll: true });
    },
    choose(key, value) {
      a[key] = value === 'true' ? true : value === 'false' ? false : value;
      save();
    },
    input(el) {
      if (el.dataset.aktfeld) { a[el.dataset.aktfeld] = el.value; save(); return showDescription(); }
      $('[data-logtext]').textContent = nameLine();
      run?.typing();
    },
    key: (note, on, t) => run?.key(note, on, t),
    poll() { run?.poll(); showTime(); },
    sync() { sync(); update(); },
    closeEnding() { closeEnding?.(); closeEnding = null; },
    get running() { return !!run; },
    get active() { return !!run && !run.paused; },
  };
}
