// Bausteine für die Hilfe, in allen Sprachen gleich.
export const rows = (list, cls = '') => `<div>${list.map(([a, b, c]) => `<div class="zl ${cls}">${cls ? `<b>${a}</b><span>${b}</span>` : `<span>${a}</span><b class="mono">${b}</b><span>${c}</span>`}</div>`).join('')}</div>`;
export const steps = (list) => `<ol>${list.map((t) => `<li>${t}</li>`).join('')}</ol>`;
/** Link auf eine Gruppe der Einstellungen: ton, training, taste, profil oder darstellung */
export const link = (group, text) => `<button class="link" data-zu="einstellungen" data-gruppe="${group}">${text}</button>`;
