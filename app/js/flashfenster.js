// Fenster zum Laden der Interface-Software: Board suchen, bestätigen, laden, Ergebnis zeigen.
import { T } from './texte.js';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** box: Ort für das Fenster, page: Seite dahinter, flasher: Brücke zur Hülle, running(): Läuft auf dem Interface die aktuelle Software? failed(Grund): Es hat nicht geklappt. */
export function openFlasher({ box, page, flasher, running, failed = () => {} }) {
  const x = T.flashen;
  const before = document.activeElement;
  let state = 'suche'; // suche, reset, laden, fertig, fehler
  let boards = [];
  let model = false;
  let shown = '';
  let error = '';
  let open = true;
  let share = 0;

  const close = () => {
    open = false;
    box.innerHTML = '';
    box.onkeydown = null;
    page.inert = false;
    // Der Reiter «Version» zeichnet seine Karten neu, wenn das Board kommt oder geht.
    (before?.isConnected ? before : page.querySelector('[data-tu=flashen]'))?.focus();
  };
  const can = { laden: () => model && boards.length === 1 && !boards[0].falsch, reset: () => model && !boards.length };
  const found = () => {
    if (!boards.length) return `<p>${x.keines}</p>`;
    if (boards.length > 1) return `<p>${x.mehrere(boards.map((b) => b.name).join(', '))}</p>`;
    const [b] = boards;
    return b.falsch ? `<p>${x.falsch}</p>` : `<p><b>${x.gefunden(b.name, b.id)}</b></p><p>${running() ? x.laeuft : x.ersetzt}</p>`;
  };
  const views = {
    suche: () => ({
      body: `<p>${x.noetig}</p><div class="fund" role="status">${found()}</div><label class="haken"><input type="checkbox" data-modell${model ? ' checked' : ''}> <span>${x.modell}</span></label>`,
      buttons: [boards.length ? ['laden', x.laden, true] : ['reset', x.ohne, false], ['zu', x.abbrechen, false]],
    }),
    reset: () => ({ body: `<p>${x.reset}</p><p role="status">${x.wartet}</p>`, buttons: [['stopp', x.abbrechen, false]] }),
    laden: () => ({ body: `<p>${x.stecken}</p><progress max="1" value="${share}" aria-label="${x.titelLaden}"></progress>`, buttons: [] }),
    fertig: () => ({ body: `<p>${error ? x.stumm : x.fertig}</p>`, buttons: [['zu', x.schliessen, true]] }),
    fehler: () => ({ body: `<p>${x.fehler[error]}</p>${error === 'recht' ? '' : `<p>${x.rettung}</p>`}`, buttons: [['suche', x.nochmals, true], ['zu', x.schliessen, false]] }),
  };
  const titles = { suche: x.titel, reset: x.titel, laden: x.titelLaden, fertig: x.titelFertig, fehler: x.titelFehler };

  function show() {
    if (!open) return;
    const { body, buttons } = views[state]();
    const html = `<div class="decke"><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="ft" tabindex="-1"><h2 id="ft">${titles[state]}</h2><div id="fp">${body}</div>${buttons.length ? `<div class="knoepfe">${buttons.map(([key, text, main]) => `<button class="btn${main ? ' voll' : ''}" data-flash="${key}"${can[key] && !can[key]() ? ' disabled' : ''}>${text}</button>`).join('')}</div>` : ''}</div></div>`;
    if (html === shown) return;
    const focus = document.activeElement?.closest?.('#frage') ? (document.activeElement.dataset.flash ?? (document.activeElement.matches('[data-modell]') ? 'modell' : '')) : '';
    box.innerHTML = html;
    shown = html;
    (box.querySelector(focus === 'modell' ? '[data-modell]' : `[data-flash="${focus}"]:not(:disabled)`) ?? box.querySelector('[data-modell], [data-flash]:not(:disabled)') ?? box.querySelector('.dlg')).focus();
  }
  const go = (next) => { state = next; show(); };

  /** Hält die Anzeige aktuell, während die Person ein- oder aussteckt */
  async function search() {
    error = '';
    go('suche');
    while (open && state === 'suche') {
      const now = await flasher.boards().catch(() => []);
      if (!open || state !== 'suche') return;
      boards = now;
      show();
      await sleep(500);
    }
  }

  async function load(byHand) {
    share = 0;
    go(byHand ? 'reset' : 'laden');
    const result = await flasher.load(byHand, (now, value) => {
      share = value ?? share;
      const bar = box.querySelector('progress');
      if (now !== state && open && state !== 'suche') go(now); else if (bar) bar.value = share;
    }).catch(() => 'antwort');
    if (!open || result === 'gestoppt') return;
    if (result) { failed(result); error = result; go('fehler'); return; }
    for (let t = 0; t < 12000 && !running(); t += 300) await sleep(300);
    error = running() ? '' : 'stumm';
    if (error) failed(error);
    go('fertig');
  }

  const press = {
    zu: close,
    suche: search,
    stopp: () => { flasher.stop(); search(); },
    reset: () => { if (can.reset()) load(true); },
    laden: () => { if (can.laden()) load(false); },
  };
  box.onclick = (e) => { const b = e.target.closest('[data-flash]'); if (b && open) press[b.dataset.flash](); };
  box.onchange = (e) => { if (e.target.matches('[data-modell]')) { model = e.target.checked; show(); } };
  box.onkeydown = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); if (state === 'reset') press.stopp(); else if (state !== 'laden') close(); }
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const all = [...box.querySelectorAll('input, button:not(:disabled)')];
    if (all.length) all[(all.indexOf(document.activeElement) + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
  };
  page.inert = true;
  search();
}
