import { arrange, headroom, peaks, QRN_LEVEL } from './audio.js';

const VOICE = 64; // Note der ersten Stimme: 64 Rufzeichen, 65 und 66 Störstationen
const CC = { PITCH: 25, NOISE: 28, SILENCE: 123 };
const ALONE = 0.7; // Lautstärke eines einzelnen Chasers im Pile-up. Lauter als im Gedränge, aber nicht gleich dreimal so laut.
const AHEAD = 120; // ms, so weit im Voraus gehen Meldungen an das Interface
const on = (voice, level) => [0x90, VOICE + voice, Math.max(1, Math.min(127, Math.round(level)))];
const off = (voice) => [0x80, VOICE + voice, 0];

const noise = (volume) => [0xb0, CC.NOISE, Math.max(1, Math.round(127 * volume * QRN_LEVEL * 2))];

/**
 * Alle Meldungen für ein Rufzeichen oder ein Pile-up (siehe arrange), t in ms ab Beginn, volume 0 bis 1.
 * Töne haben zusätzlich share, ihren Anteil an der Lautstärke. loud(share, volume) rechnet ihn um,
 * so lässt sich die Lautstärke während der Ausgabe noch ändern.
 */
export function messages(call, conditions, volume) {
  const { parts, end } = arrange(call, conditions);
  // Platz für das Bandrauschen bleibt immer frei, im Training läuft es unabhängig vom Rufzeichen.
  // Mit Störstationen bei jeder Lautstärke gleich stark absenken, sonst bewirkt der Regler im oberen Bereich nichts.
  const mix = parts.length > 1 ? headroom(peaks(parts), 1 - 2 * QRN_LEVEL) : typeof call === 'string' ? 1 : ALONE;
  const loud = (share, v) => share * Math.min(127 * v * mix, 127 - noise(v)[2]);
  const list = [];
  const used = new Set();
  for (const { voice, hz, level, fade, tones } of [...parts].sort((a, b) => (a.tones[0]?.start ?? 0) - (b.tones[0]?.start ?? 0))) {
    // Hat die Stimme schon jemand benutzt, wechselt die Tonhöhe erst in der Pause dazwischen.
    list.push({ t: used.has(voice) ? tones[0].start - 25 : 0, data: [0xb0, CC.PITCH + voice, Math.round(hz / 10)] });
    used.add(voice);
    for (const { start: t, length } of tones) {
      const share = level * fade(t / 1000);
      list.push({ t, share, data: on(voice, loud(share, volume)) }, { t: t + length, data: off(voice) });
    }
  }
  if (conditions.qrn === 'leicht') list.push({ t: 0, data: noise(volume) });
  list.push({ t: end + 100, data: [0xb0, CC.SILENCE, 0] });
  // Bei gleicher Zeit zuerst ausschalten
  list.sort((a, b) => a.t - b.t || a.data[0] - b.data[0]);
  return { list, end, loud };
}

/** Lässt das Interface die Rufzeichen erzeugen. Gleiche Bedienung wie Player. */
export class BoardPlayer {
  constructor(send, volume) {
    this.volume = volume;
    this.raw = send;
  }

  /** «Ruhe» schaltet am Interface auch das Rauschen aus. Soll es weiterlaufen, verstummen nur die drei Stimmen, sonst gäbe es eine kurze Lücke. */
  send(data, t) {
    if (this.ambient && data[0] === 0xb0 && data[1] === CC.SILENCE) {
      for (const voice of [0, 1, 2]) this.raw(off(voice), t);
    } else this.raw(data, t);
  }

  /** Bandrauschen, das im Training durchgehend läuft. Ohne Meldung verstummt das Interface nach 3 Sekunden. */
  background(on) {
    if (on === !!this.ambient) return;
    const refresh = () => this.raw(noise(this.volume()));
    if (on) {
      this.ambient = setInterval(refresh, 1000);
      return refresh();
    }
    clearInterval(this.ambient);
    this.ambient = null;
    this.raw([0xb0, CC.NOISE, 0]);
    // Falls schon abgeschickte Meldungen es nochmals einschalten
    this.raw([0xb0, CC.NOISE, 0], performance.now() + AHEAD + 20);
  }

  /** Die Lautstärke hat sich geändert. Töne holen sie sich beim Abschicken selbst, das Bandrauschen sofort. */
  adjust() { if (this.ambient) this.raw(noise(this.volume())); }

  play(call, conditions, done) {
    this.stop();
    const { list, end, loud } = messages(call, conditions, this.volume());
    const start = Math.max(performance.now() + 20, this.quietAt ?? 0);
    const pump = () => {
      const now = performance.now();
      while (list.length && start + list[0].t < now + AHEAD) {
        const { t, data, share } = list.shift();
        this.send(share === undefined ? data : on(data[1] - VOICE, loud(share, this.volume())), start + t);
      }
      if (done && now >= start + end) { const fn = done; done = null; fn(); }
      if (!list.length && !done && this.timer === timer) { clearInterval(timer); this.timer = null; }
    };
    const timer = setInterval(pump, 20);
    this.timer = timer;
    pump();
  }

  /** Schon abgeschickte Meldungen lassen sich nicht zurückholen, darum kommt das zweite «Ruhe» nach der letzten. */
  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    const now = performance.now();
    this.quietAt = now + AHEAD + 10;
    this.send([0xb0, CC.SILENCE, 0]);
    this.send([0xb0, CC.SILENCE, 0], this.quietAt);
  }
}
