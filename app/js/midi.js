import { NOTE } from './decoder.js';

const CC = { VOLUME: 7, WPM: 20, TONE: 21, IAMBIC: 22, SWAP: 23, KEY: 24, ALIVE: 29, BOUNCE_TIP: 117, BOUNCE_RING: 118, VERSION: 119 };
/** Fassung der Interface-Software, die der App beiliegt. Gleich wie VERSION in cw-interface-test.ino. */
export const FIRMWARE = 4;
const NAMES = /pro micro|arduino|leonardo|cw-trainer/i;

/**
 * Verbindung zum Interface per USB-MIDI.
 * status: 'suche', 'verbunden', 'getrennt', 'gesperrt' (Zugriff verweigert oder nicht möglich)
 */
export class Interface {
  constructor({ onKey, onStatus, onBounce = () => {} }) {
    this.onKey = onKey;
    this.onBounce = onBounce;
    this.onStatus = onStatus;
    this.status = 'suche';
    this.settings = null;
    this.version = 1;
    this.muted = false;
  }

  /** Kann das Interface selbst Rufzeichen ausgeben? Ab Fassung 2 seines Programms. */
  get canPlay() { return this.status === 'verbunden' && this.version >= 2; }

  /** Meldet das Interface das Prellen der Kontakte? Ab Fassung 3. */
  get canMeasure() { return this.status === 'verbunden' && this.version >= 3; }

  play(data, t) { this.output?.send(data, t); }

  async connect() {
    try {
      this.access = await navigator.requestMIDIAccess();
    } catch {
      return this.report('gesperrt');
    }
    this.access.onstatechange = () => this.scan();
    this.scan();
  }

  scan() {
    const find = (ports) => [...ports.values()].find((p) => p.state === 'connected' && NAMES.test(p.name ?? ''));
    const input = find(this.access.inputs);
    const output = find(this.access.outputs);
    if (input === this.input && output === this.output && this.status === (input ? 'verbunden' : 'getrennt')) return;
    if (this.input && this.input !== input) this.input.onmidimessage = null;
    this.input = input;
    this.output = output;
    this.version = 1;
    if (!input) return this.report('getrennt');
    input.onmidimessage = (e) => this.receive(e);
    this.send();
    this.report('verbunden');
  }

  report(status) { this.status = status; this.onStatus(status); }

  receive({ data, timeStamp }) {
    const [state, note, velocity] = data;
    const type = state & 0xf0;
    if (type === 0xb0 && note === CC.VERSION && velocity !== this.version) {
      this.version = velocity;
      this.alive();
      return this.onStatus(this.status);
    }
    // Nach jedem Tastendruck der längste Unterbruch in Schritten von 0,5 ms
    if (type === 0xb0 && (note === CC.BOUNCE_TIP || note === CC.BOUNCE_RING)) return this.onBounce(note === CC.BOUNCE_TIP ? 'tip' : 'ring', velocity / 2);
    if ((type !== 0x90 && type !== 0x80) || note < NOTE.DIT || note > NOTE.RING) return;
    this.onKey(note, type === 0x90 && velocity > 0, timeStamp || performance.now());
  }

  /** Stellt das Interface ein, beim Verbinden und nach jeder Änderung */
  configure(settings) { this.settings = settings; this.send(); }

  /** Schaltet nur den Mithörton stumm, das Interface meldet die Tasten weiterhin. */
  mute(on) {
    if (on === this.muted) return;
    this.muted = on;
    if (this.output && this.settings) this.output.send([0xb0, CC.VOLUME, on ? 0 : this.settings.sidetone]);
  }

  /**
   * Lebenszeichen für die Status-LED, jede Sekunde. Der Wert sagt, wie viele Sekunden es gilt, 0 heisst beendet.
   * Im Hintergrund drosselt der Browser die Zeitgeber auf einen pro Minute. Ältere Fassungen als 4 bekommen keines:
   * Dort hielte es einen abgebrochenen Ton am Leben.
   */
  alive(seconds = document.hidden ? 100 : 3) {
    if (this.status === 'verbunden' && this.output && this.version >= 4) this.output.send([0xb0, CC.ALIVE, seconds]);
  }

  send() {
    if (!this.output || !this.settings) return;
    const { keyWpm, hz, iambic, swap, key, sidetone } = this.settings;
    const values = [[CC.VOLUME, this.muted ? 0 : sidetone], [CC.WPM, keyWpm], [CC.TONE, Math.round(hz / 10)], [CC.IAMBIC, iambic === 'B' ? 1 : 0], [CC.SWAP, swap ? 1 : 0], [CC.KEY, key === 'paddle' ? 1 : 0]];
    for (const [controller, value] of values) this.output.send([0xb0, controller, value]);
  }
}
