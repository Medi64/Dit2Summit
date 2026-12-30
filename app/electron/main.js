// Hülle für macOS, Windows und Linux. Zeigt die App in einem eigenen Fenster, ohne Internet und ohne Browser.
import { app, BrowserWindow, clipboard, ipcMain, Menu, net, protocol, session, shell } from 'electron';
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { findBoards, load, parseHex } from '../js/flashen.js';
import { serial } from './seriell.js';

const ROOT = path.join(import.meta.dirname, '..');
const URL_START = 'cwtrainer://app/index.html';
const PUBLIC = /^(index\.html|style\.css|icon\.svg|(js|fonts)\/[\w.-]+)$/;

// Eigenes Protokoll, damit Module und gespeicherte Daten wie auf einer Website funktionieren
protocol.registerSchemesAsPrivileged([{ scheme: 'cwtrainer', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// Der Ordner heisst wie die App vor der Umbenennung, sonst wären Punkte und Einstellungen weg
// Mit --probe startet die App wie beim allerersten Mal, in einem eigenen Ordner, der bei jedem Start geleert wird.
const trial = process.argv.includes('--probe');
const data = path.join(app.getPath('appData'), trial ? 'CW-Trainer-Probe' : 'CW-Trainer');
if (trial) { rmSync(data, { recursive: true, force: true }); mkdirSync(data); }
app.setPath('userData', data);

// Unter Linux nimmt Chromium sonst 512 Werte je Tonpuffer. Der Seitenton käme dann mit 23 bis 51 ms, so mit rund 18 ms.
if (process.platform === 'linux') app.commandLine.appendSwitch('audio-buffer-size', '128');

if (process.platform === 'win32') app.setAppUserModelId('ch.cw-trainer.app'); // eigenes Symbol in der Taskleiste

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;

function open() {
  win = new BrowserWindow({
    width: 1280, height: 832, minWidth: 480, minHeight: 640, useContentSize: true,
    title: 'Dit2Summit', backgroundColor: '#0e1712',
    webPreferences: { preload: path.join(import.meta.dirname, 'bruecke.cjs'), backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }, // Ton schon beim Startlogo
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => { if (e.url !== URL_START) e.preventDefault(); });
  win.on('closed', () => { win = null; });
  win.loadURL(URL_START);
}

const LABELS = {
  de: {
    about: 'Über Dit2Summit', hide: 'Dit2Summit ausblenden', hideOthers: 'Andere ausblenden', quit: 'Dit2Summit beenden',
    edit: 'Bearbeiten', undo: 'Widerrufen', redo: 'Wiederholen', cut: 'Ausschneiden', copy: 'Kopieren', paste: 'Einsetzen', selectAll: 'Alles auswählen',
    window: 'Fenster', minimize: 'Im Dock ablegen', togglefullscreen: 'Vollbild', close: 'Schliessen',
  },
  en: {
    about: 'About Dit2Summit', hide: 'Hide Dit2Summit', hideOthers: 'Hide Others', quit: 'Quit Dit2Summit',
    edit: 'Edit', undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', selectAll: 'Select All',
    window: 'Window', minimize: 'Minimize', togglefullscreen: 'Full Screen', close: 'Close',
  },
  fr: {
    about: 'À propos de Dit2Summit', hide: 'Masquer Dit2Summit', hideOthers: 'Masquer les autres', quit: 'Quitter Dit2Summit',
    edit: 'Édition', undo: 'Annuler', redo: 'Rétablir', cut: 'Couper', copy: 'Copier', paste: 'Coller', selectAll: 'Tout sélectionner',
    window: 'Fenêtre', minimize: 'Placer dans le Dock', togglefullscreen: 'Plein écran', close: 'Fermer',
  },
};

/** Menüleiste auf dem Mac, in der Sprache der Oberfläche */
function showMenu(language) {
  if (process.platform !== 'darwin') return Menu.setApplicationMenu(null);
  const t = LABELS[language] ?? LABELS.de;
  const items = (...roles) => roles.map((role) => (role ? { role, label: t[role] } : { type: 'separator' }));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Dit2Summit', submenu: items('about', null, 'hide', 'hideOthers', null, 'quit') },
    { label: t.edit, submenu: items('undo', 'redo', null, 'cut', 'copy', 'paste', 'selectAll') },
    { label: t.window, submenu: items('minimize', 'togglefullscreen', 'close') },
  ]));
}
ipcMain.on('sprache', (_, language) => showMenu(language));

/**
 * Kopiert die Interface-Software in den Benutzerordner und öffnet sie dort. In der App selbst liesse sie sich nicht übersetzen:
 * PlatformIO schreibt in den Ordner, das bräche die Signatur der Mac-App, und unter Linux fehlt das Recht dazu.
 * Der Name enthält die Version, und vorhandene Dateien bleiben, damit eigene Änderungen nie verloren gehen.
 */
ipcMain.handle('interface-ordner', async () => {
  const folder = path.join(app.getPath('home'), `Dit2Summit-Interface-${app.getVersion()}`);
  try { cpSync(path.join(ROOT, 'interface'), folder, { recursive: true, force: false }); } catch { return ''; }
  await shell.openPath(folder);
  return folder;
});

// Angaben für den Support, ohne Rechnername, Benutzer und Pfade
ipcMain.handle('system', () => {
  const name = {
    darwin: () => `macOS ${process.getSystemVersion()}`,
    win32: () => `${os.version()} (${os.release()})`,
    linux: () => `${/^PRETTY_NAME="?([^"\n]+)/m.exec(readFileSync('/etc/os-release', 'utf8'))[1]} (${os.release()})`,
  }[process.platform];
  let system = `${os.type()} ${os.release()}`;
  try { system = name(); } catch { /* dann der einfache Name */ }
  const { gebaut } = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')); // trägt das Bauprogramm ein
  return { version: app.getVersion(), built: gebaut ?? null, os: system, arch: process.arch, cpu: os.cpus()[0]?.model.trim() ?? '?' };
});
ipcMain.handle('kopieren', (_, text) => { clipboard.writeText(text.slice(0, 20000)); return true; });
ipcMain.on('problem-melden', () => shell.openExternal('https://github.com/Medi64/Dit2Summit/issues')); // feste Adresse, die Seite wählt sie nicht

// Interface-Software direkt laden. Die Seite kann nur suchen, starten und abbrechen, was geladen wird, bestimmt die Hülle.
let flashing = null;
ipcMain.handle('flash-boards', async () => (await findBoards(serial)).map(({ id, name, boot, falsch }) => ({ id, name, boot, falsch })));
ipcMain.handle('flash-laden', async (event, byHand) => {
  if (flashing) return 'antwort';
  const run = flashing = { stop: false };
  const tell = (...news) => { if (!event.sender.isDestroyed()) event.sender.send('flash-stand', ...news); };
  try {
    const image = parseHex(readFileSync(path.join(ROOT, 'firmware/interface-5V-16MHz.hex'), 'utf8'));
    return await load(serial, image, { byHand: byHand === true, onState: (state) => tell(state), progress: (share) => tell('laden', share), stop: () => run.stop });
  } catch { return 'datei'; } finally { flashing = null; }
});
ipcMain.on('flash-stopp', () => { if (flashing) flashing.stop = true; });

app.whenReady().then(() => {
  protocol.handle('cwtrainer', (request) => {
    const file = decodeURIComponent(new URL(request.url).pathname).slice(1);
    return PUBLIC.test(file) ? net.fetch(pathToFileURL(path.join(ROOT, file)).href) : new Response('', { status: 404 });
  });
  // Erlaubt ist nur MIDI, für das Interface. Electron meldet jede MIDI-Anfrage als «midiSysex».
  const allowed = (permission) => permission === 'midi' || permission === 'midiSysex';
  session.defaultSession.setPermissionRequestHandler((_, permission, done) => done(allowed(permission)));
  session.defaultSession.setPermissionCheckHandler((_, permission) => allowed(permission));
  showMenu('de'); // bis sich die Seite meldet
  open();
  app.on('activate', () => { if (!win) open(); });
});

app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
app.on('window-all-closed', () => app.quit());
