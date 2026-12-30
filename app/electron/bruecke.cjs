// Verbindet Seite und Hülle: Die Seite meldet ihre Sprache, damit die Menüleiste dazu passt,
// und kann die beiliegende Interface-Software in den Benutzerordner legen lassen. Dazu kann sie die Interface-Software auf einen Pro Micro laden lassen. Für den Support
// liest sie Version und Rechner, legt Text in die Zwischenablage und öffnet die Meldungen auf GitHub. Mehr kann sie nicht auslösen.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('huelle', {
  sprache: (language) => ipcRenderer.send('sprache', String(language)),
  interfaceOrdner: () => ipcRenderer.invoke('interface-ordner'),
  system: () => ipcRenderer.invoke('system'), // Angaben für den Support
  kopieren: (text) => ipcRenderer.invoke('kopieren', String(text)),
  problemMelden: () => ipcRenderer.send('problem-melden'),
  // Interface-Software auf den Pro Micro laden, auf dem Mac und unter Linux
  flasher: ['darwin', 'linux'].includes(process.platform) ? {
    boards: () => ipcRenderer.invoke('flash-boards'),
    load: async (byHand, onNews) => {
      const listen = (_, state, share) => onNews(state, share);
      ipcRenderer.on('flash-stand', listen);
      try { return await ipcRenderer.invoke('flash-laden', byHand === true); } finally { ipcRenderer.off('flash-stand', listen); }
    },
    stop: () => ipcRenderer.send('flash-stopp'),
  } : null,
});
