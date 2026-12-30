// Startet Google Chrome unsichtbar mit einem eigenen, leeren Datenordner und bedient darin die App.
// Die eigenen Übungsdaten liegen woanders und bleiben unberührt. Braucht nichts ausser Chrome und Node.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const APP = path.join(import.meta.dirname, '..', '..');
export const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ttf': 'font/ttf' };

const PROFILE = { name: 'René', call: 'HB9ABC', goal: 'rufzeichen', from: 15, to: 18, keyTo: 18, minutes: 90 };

/** Liefert die App aus, nur auf diesem Rechner */
async function serve(port = 0) {
  const server = createServer(async (request, response) => {
    const file = path.join(APP, decodeURIComponent(new URL(request.url, 'http://x').pathname));
    try {
      if (!file.startsWith(APP + path.sep)) throw new Error();
      const content = await readFile(file);
      response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(content);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((done) => server.listen(port, '127.0.0.1', done));
  return server;
}

export class Browser {
  static async launch({ folder, port } = {}) {
    const b = new Browser();
    b.server = await serve(port);
    b.own = !folder;
    b.folder = folder ?? await mkdtemp(path.join(tmpdir(), 'dit2summit-test-'));
    b.process = spawn(CHROME, ['--headless=new', `--user-data-dir=${b.folder}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--mute-audio', '--window-size=1280,832', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const address = await new Promise((done, fail) => {
      let text = '';
      const timer = setTimeout(() => fail(new Error(`Chrome antwortet nicht:\n${text}`)), 30000);
      b.process.stderr.on('data', (d) => {
        text += d;
        const found = text.match(/DevTools listening on (ws:\S+)/);
        if (found) { clearTimeout(timer); done(found[1]); }
      });
      b.process.on('exit', () => { clearTimeout(timer); fail(new Error(`Chrome ist beendet:\n${text}`)); });
    });
    b.socket = new WebSocket(address);
    await new Promise((done, fail) => { b.socket.onopen = done; b.socket.onerror = fail; });
    b.waiting = new Map();
    b.id = 0;
    b.socket.onmessage = ({ data }) => {
      const { id, result, error } = JSON.parse(data);
      const call = b.waiting.get(id);
      if (!call) return;
      b.waiting.delete(id);
      if (error) call.fail(new Error(`${call.method}: ${error.message}`)); else call.done(result);
    };
    return b;
  }

  send(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((done, fail) => {
      this.waiting.set(id, { done, fail, method });
      this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  /**
   * Öffnet die App mit eigenen Daten.
   * settings, activator, sessions, …: gespeicherte Daten beim Start. profile: null für den allerersten Start.
   * shared: im gemeinsamen Speicher des Datenordners statt in einem eigenen.
   */
  async open({ settings = {}, profile = PROFILE, seed = Number(process.env.SEED ?? 1), shared = false, ...rest } = {}) {
    const context = shared ? {} : { width: 1280, height: 832, ...await this.send('Target.createBrowserContext') };
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', ...context });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, sessionId, targetId);
    const saved = { settings: { wpm: 20, keyWpm: 20, ...settings }, profile, ...rest };
    const source = `window.__start = ${JSON.stringify({ seed, saved })};\n${await readFile(path.join(import.meta.dirname, 'seite.js'), 'utf8')}`;
    await page.send('Page.enable');
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source });
    await page.load(this.url);
    return page;
  }

  /** Gespeicherte Daten gelten pro Port, ein zweiter Start braucht darum denselben. */
  get port() { return this.server.address().port; }
  get url() { return `http://127.0.0.1:${this.port}/test/simulation.html`; }

  /** Beendet Chrome ordentlich, damit es alles speichert */
  async close() {
    const gone = new Promise((done) => (this.process.exitCode === null ? this.process.once('exit', done) : done()));
    this.send('Browser.close').catch(() => {});
    const timer = setTimeout(() => this.process.kill(), 10000);
    await gone;
    clearTimeout(timer);
    this.socket.close();
    this.server.closeAllConnections();
    await new Promise((done) => this.server.close(done));
    if (this.own) await rm(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

const KEYS = { Enter: ['Enter', 13, '\r'], Escape: ['Escape', 27], ArrowRight: ['ArrowRight', 39], p: ['KeyP', 80, 'p'] };

export class Page {
  constructor(browser, sessionId, targetId) { Object.assign(this, { browser, sessionId, targetId }); }

  send(method, params) { return this.browser.send(method, params, this.sessionId); }

  /** Führt fn(...args) in der Seite aus und gibt das Ergebnis zurück */
  async run(fn, ...args) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression: `(${fn})(${args.map((a) => JSON.stringify(a) ?? 'undefined').join(',')})`, awaitPromise: true, returnByValue: true, userGesture: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  async load(url) {
    await this.send('Page.navigate', { url });
    for (let i = 0; !(await this.run(() => document.readyState === 'complete' && !!window.cw && !!document.querySelector('#app')?.firstChild)); i++) {
      if (i > 200) throw new Error('Die App startet nicht');
      await new Promise((r) => setTimeout(r, 25));
    }
    await this.run(() => window.pruef.ready());
    // Die Einstellungen gingen schon vor ready() ans Interface, darum einmal ein- und ausstecken.
    await this.plug(false);
    await this.plug(true);
    if (await this.run(() => !!document.querySelector('#logo .sign'))) await this.click('#logo .sign');
    await this.advance(500);
  }

  advance(ms) { return this.run((t) => window.pruef.advance(t), ms); }
  plug(on) { return this.run((o) => { window.cw.stecker(o); }, on); }
  key(text, options) { return this.run((t, o) => window.pruef.key(t, o), text, options); }
  mark() { return this.run(() => { window.pruef.mark = window.pruef.now; }); }
  heard() { return this.run(() => window.pruef.heard()); }
  stored() { return this.run(() => window.pruef.stored); }
  errors() { return this.run(() => window.pruef.errors); }
  /** Meldungen der App ans Interface seit mark(): [Status, Nummer, Wert] */
  sent() { return this.run(() => window.pruef.sent.filter((m) => m.t >= window.pruef.mark).map((m) => m.data)); }
  text(selector = '#app') { return this.run((s) => document.querySelector(s)?.innerText ?? null, selector); }
  html(selector) { return this.run((s) => document.querySelector(s)?.innerHTML ?? null, selector); }

  /** Wartet in der Zeit der App. Gibt die Dauer in ms zurück. */
  async until(fn, max = 30000, what = String(fn)) {
    const ms = await this.run(`(max) => window.pruef.until(${fn}, max)`, max);
    if (ms === null) throw new Error(`Nach ${max} ms nicht eingetreten: ${what}\nAuf der Seite steht:\n${await this.text('body')}`);
    return ms;
  }

  /** Klickt mit der Maus auf die Mitte. Liegt etwas darüber oder ist das Ziel unsichtbar, ist das ein Fehler. */
  async click(selector, label) {
    const at = await this.run((s, l) => {
      const el = [...document.querySelectorAll(s)].find((e) => !l || e.innerText.trim() === l);
      if (!el) return `fehlt: ${s} ${l ?? ''}`;
      if (el.disabled) return `gesperrt: ${s}`;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const { x, y, width, height } = el.getBoundingClientRect();
      const [cx, cy] = [x + width / 2, y + height / 2];
      const top = document.elementFromPoint(cx, cy);
      return width && (el.contains(top) || top?.contains(el)) ? [cx, cy] : `verdeckt oder unsichtbar: ${s}`;
    }, selector, label);
    if (typeof at === 'string') throw new Error(at);
    const mouse = { x: at[0], y: at[1], button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', { ...mouse, type: 'mousePressed' });
    await this.send('Input.dispatchMouseEvent', { ...mouse, type: 'mouseReleased' });
    await this.advance(1);
  }

  async press(key) {
    const [code, number, text] = KEYS[key];
    const event = { key, code, windowsVirtualKeyCode: number };
    await this.send('Input.dispatchKeyEvent', { ...event, type: 'keyDown', text });
    await this.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
    await this.advance(1);
  }

  /** Schreibt ins Feld, das gerade den Fokus hat, oder ersetzt den Inhalt von selector */
  async type(text, selector) {
    if (selector) await this.run((s) => { const el = document.querySelector(s); el.focus(); el.select(); }, selector);
    await this.send('Input.insertText', { text });
    await this.advance(1);
  }

  /** Stellt einen Schieber wie mit der Maus: laufend input, beim Loslassen change */
  slide(selector, value) {
    return this.run((s, v) => {
      const el = document.querySelector(s);
      el.value = v;
      for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
    }, selector, value);
  }

  close() { return this.browser.send('Target.closeTarget', { targetId: this.targetId }); }
}
