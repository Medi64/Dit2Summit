import { Decoder } from './decoder.js';
import { ditMs } from './morse.js';

const MOST = 600; // Zeichen, ältere fallen vorne weg

/**
 * Freies Geben: schreibt fortlaufend mit, was getastet wird. Keine Punkte, nichts wird gespeichert.
 * poll() regelmässig aufrufen.
 */
export class FreeKeyer {
  constructor({ wpm, extraGap = 0, text = '', onChange = () => {} }) {
    this.text = text;
    this.onChange = onChange;
    this.decoder = new Decoder({
      wpm, extraGap,
      onChar: ({ char }) => this.write(char),
      onEnd: () => this.nextWord(),
    });
    // Ein neues Wort beginnt in der Mitte zwischen Zeichenabstand (3) und Wortabstand (7).
    this.decoder.wordGap = () => (5 + (5 / 3) * extraGap) * this.decoder.dit;
  }

  key(note, on, t) { this.decoder.key(note, on, t); }

  poll(t) { this.decoder.poll(t); }

  /** Neues Tempo während des Gebens. Der Text und ein angefangenes Zeichen bleiben. */
  setWpm(wpm) { this.decoder.nominal = this.decoder.dit = ditMs(wpm); }

  write(char) {
    this.text = (this.text + char).slice(-MOST);
    this.onChange(this.text);
  }

  nextWord() {
    const { dit } = this.decoder; // beim Straight Key gilt das gemessene Tempo weiter
    this.decoder.reset();
    this.decoder.dit = dit;
    this.write(' ');
  }

  clear() {
    this.decoder.reset();
    this.text = '';
    this.onChange('');
  }
}
