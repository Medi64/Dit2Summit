// Hinweis, solange das Interface fehlt: Bild des Pro Micro am USB-Kabel, daneben das Symbol für die Interface-Software.
import { T } from './texte.js';

const PINS = Array.from({ length: 12 }, (_, i) => 71 + i * 11);
const pads = (y) => PINS.map((x) => `<circle cx="${x}" cy="${y}" r="3.1"/>`).join('');
const legs = [-9, -3, 3, 9].map((d) => `M${d} -15V-19M${d} 15V19M-15 ${d}H-19M15 ${d}H19`).join('');

/** Arduino Pro Micro von oben, links steckt das USB-Kabel */
const BOARD = `<svg class="promicro" viewBox="0 0 208 76" role="img" aria-label="PRO_MICRO"><path class="kabel" d="M0 38H22"/><rect class="stecker" x="18" y="25" width="24" height="26" rx="4"/>
<rect class="platine" x="58" y="5" width="146" height="66" rx="4"/><rect class="metall" x="42" y="27" width="28" height="22" rx="2"/><g class="pads">${pads(12.5)}${pads(63.5)}</g>
<g transform="translate(124 38) rotate(45)"><path class="beine" d="${legs}"/><rect class="chip" x="-14" y="-14" width="28" height="28" rx="1.5"/><circle class="punkt" cx="-9" cy="9" r="1.7"/></g>
<rect class="metall" x="84" y="30" width="9" height="16" rx="4"/><rect class="chip" x="155" y="29" width="9" height="7"/><rect class="chip" x="155" y="41" width="9" height="7"/><g class="led"><rect x="172" y="27" width="7" height="4.5"/><rect x="172" y="36" width="7" height="4.5"/><rect x="172" y="45" width="7" height="4.5"/></g></svg>`;

/** Programmfenster, aus dem ein Pfeil auf einen Chip zeigt */
const SOFTWARE = `<svg class="software" viewBox="0 0 76 76" aria-hidden="true"><rect class="fenster" x="5" y="4" width="66" height="37" rx="5"/><path class="strich" d="M5 13H71M29 20l-7 6.5 7 6.5M47 20l7 6.5-7 6.5M41 18.5l-6 16"/>
<path class="pfeil" d="M33.5 44h9v6h6L38 59 27.5 50h6z"/><rect class="chip" x="17" y="61" width="42" height="11" rx="2"/><path class="strich" d="M12 64.5h5M12 69h5M59 64.5h5M59 69h5"/></svg>`;

/** Inhalt des Hinweises. In der Einrichtung klappt die Anleitung auf, sonst führt ein Link in die Hilfe. */
export function connectionHelp(status, setup) {
  const text = T.verbindungHilfe[status];
  if (!text) return setup ? `<b>${T.profil.steckt}</b>` : '';
  if (status !== 'getrennt') return `<p>${text}</p>`;
  const x = T.anschluss;
  return `<div class="anschluss"><div>${BOARD.replace('PRO_MICRO', x.bild)}<p>${text}</p></div>
<div>${SOFTWARE}<p>${x.laden}${setup ? '' : ` <button type="button" class="link" data-zu="hilfe" data-hilfe="taste" data-ziel="laden">${x.anleitung}</button>`}</p></div>${setup ? `<details><summary>${x.anleitung}</summary>${T.hilfe.laden}</details>` : ''}</div>`;
}
