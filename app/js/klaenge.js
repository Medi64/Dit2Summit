// Geräusche und kleine Musik zu den Szenen mit den Berggeissen (szenen.js), alles berechnet.
import { filter } from './riff.js';

/** Leinwand für Töne: Jedes Geräusch kommt mit Zeitpunkt in ms, Lautstärke und Seite (-1 links bis 1 rechts) dazu. */
export function canvas(rate, ms) {
  const length = Math.ceil((ms * rate) / 1000);
  const sides = [new Float32Array(length), new Float32Array(length)];
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741824 - 1; };
  /** fn(t) gibt den Wert t Sekunden nach dem Beginn. */
  const add = (at, seconds, fn, gain = 1, pan = 0) => {
    const from = Math.round((at * rate) / 1000);
    const count = Math.round(seconds * rate);
    for (let i = 0; i < count && from + i < length; i++) {
      const v = fn(i / rate) * gain * Math.min(1, i / (0.002 * rate), (count - i) / (0.01 * rate));
      sides[0][from + i] += v * Math.min(1, 1 - pan);
      sides[1][from + i] += v * Math.min(1, 1 + pan);
    }
  };
  const sine = (hz, t) => Math.sin(2 * Math.PI * hz * t);
  /** Tonhöhe hz(t) darf sich ändern, darum wird die Schwingung aufsummiert. */
  const gliding = (hz) => { let phase = 0; return (t) => { phase += hz(t) / rate; return phase % 1; }; };

  return {
    /** Fertiger Ton, Spitzen weich begrenzt */
    get sides() { return sides.map((side) => side.map((v) => 0.8 * Math.tanh(v / 0.8))); },

    /** Zwei Hörner schlagen zusammen, der Schlag kommt vom Berg zurück. */
    horns(at) {
      const knock = (t) => (sine(410, t) * Math.exp(-t * 34) + 0.8 * sine(930, t) * Math.exp(-t * 48) + 0.5 * sine(1710, t) * Math.exp(-t * 70) + 0.8 * random() * Math.exp(-t * 260));
      add(at, 0.3, knock, 0.6);
      add(at + 390, 0.3, knock, 0.1, 0.6);
      add(at + 640, 0.3, knock, 0.05, -0.6);
    },

    /** Morsezeichen: tones von schedule() */
    morse(at, tones, hz = 700, gain = 0.3, pan = 0) {
      for (const { start, length } of tones) add(at + start, length / 1000, (t) => sine(hz, t) * Math.min(1, t / 0.006, (length / 1000 - t) / 0.006), gain, pan);
    },

    /** Blechbläser: [Halbtöne über C5, Beginn, Länge in ms] */
    fanfare(at, notes) {
      for (const [tone, start, length] of notes) {
        for (const [ratio, gain] of [[1, 1], [0.7492, 0.7]]) {
          const hz = 523.25 * 2 ** (tone / 12) * ratio;
          const seconds = length / 1000;
          add(at + start, seconds, (t) => {
            const loud = Math.min(1, t / 0.03) * Math.min(1, (seconds - t) / 0.08) * (0.75 + 0.25 * Math.exp(-t * 6));
            let v = 0;
            for (let k = 1; k < 9; k++) v += sine(hz * k * (1 + 0.003 * Math.sin(33 * t) * Math.min(1, t * 3)), t) * (loud ** (0.6 * k)) / k;
            return v * 0.13 * gain;
          });
        }
      }
    },

    /** Kauen: zwei kurze Knirscher */
    munch(at, pan = 0) {
      for (const [later, hz] of [[0, 1500], [75, 1050]]) {
        const [a, b] = [filter('peak', hz, rate, 1.5, 16), filter('low', 3200, rate)];
        add(at + later, 0.06, (t) => b(a(random() * (random() > 0.1 ? 1 : 0.2))) * Math.exp(-t * 45), 0.1, pan);
      }
    },

    gulp(at, pan = 0) {
      const phase = gliding((t) => 420 * Math.exp(-t * 9) + 90);
      add(at, 0.2, (t) => Math.sin(2 * Math.PI * phase(t)) * Math.sin(Math.PI * Math.min(1, t / 0.2)), 0.4, pan);
    },

    /** Meckern. up: am Schluss höher, wie eine Frage */
    bleat(at, { hz = 400, seconds = 0.6, up = 0, gain = 0.3, pan = 0 } = {}) {
      const phase = gliding((t) => hz * (1 + 0.05 * Math.sin(2 * Math.PI * 10.5 * t) + up * (t / seconds) ** 2 + 0.12 * Math.min(0, t / 0.08 - 1)));
      const mouth = [filter('low', 2600, rate, 1.2), filter('peak', 780, rate, 3, 12), filter('peak', 1650, rate, 4, 12), filter('high', 250, rate)];
      add(at, seconds, (t) => {
        const p = phase(t);
        const x = t / seconds;
        let v = (p < 0.4 ? Math.sin((Math.PI * p) / 0.4) ** 2 - 0.2 : -0.2) + 0.04 * random();
        v *= (0.62 + 0.38 * Math.sin(2 * Math.PI * 10.5 * t)) * Math.min(1, x * 9) * Math.min(1, (1 - x) * 4);
        for (const f of mouth) v = f(v);
        return v;
      }, gain, pan);
    },

    /** Das Abspannseil schnellt zurück. */
    boing(at, pan = 0) {
      const phase = gliding((t) => 165 + 70 * Math.exp(-t * 2.4) * Math.sin(2 * Math.PI * (9 + 5 * t) * t));
      add(at, 1.4, (t) => { const p = 2 * Math.PI * phase(t); return (Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.25 * Math.sin(3 * p)) * Math.exp(-t * 2.8); }, 0.32, pan);
    },

    /** Der Mast ächzt. */
    creak(at, seconds = 0.5, pan = 0) {
      const phase = gliding((t) => 46 + 40 * Math.sin((Math.PI * t) / seconds) + 7 * random());
      const wood = [filter('peak', 620, rate, 5, 18), filter('peak', 1350, rate, 5, 12), filter('high', 300, rate)];
      add(at, seconds, (t) => { let v = Math.exp(-phase(t) * 9) - 0.11; for (const f of wood) v = f(v); return v * Math.sin((Math.PI * t) / seconds); }, 0.09, pan);
    },
  };
}
