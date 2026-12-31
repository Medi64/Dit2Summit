// Prüft Keyer, Entprellung und Zeichenerkennung auf dem Rechner, ohne Arduino.
// c++ -std=c++11 -Wall -Wextra pruefung.cpp -o /tmp/pruefung && /tmp/pruefung
#include <algorithm>
#include <cstdlib>
#include <cmath>
#include <cstdio>
#include <functional>
#include <string>
#include <vector>
#include "../cw-interface-test/cw_core.h"

struct Mark { uint8_t note; int start, length; };
typedef std::function<bool(int)> Contact;  // Zeit in Ticks -> geschlossen

static std::vector<Mark> run(Keyer &k, Contact tip, Contact ring, int ticks) {
  Debouncer t, r;
  std::vector<Mark> marks;
  uint8_t before = 0;
  for (int i = 0; i < ticks; i++) {
    k.tick(t.update(tip(i), k.paddle), r.update(ring(i), k.paddle));
    if (k.note != before) {
      if (before) marks.back().length = i - marks.back().start;
      if (k.note) marks.push_back({k.note, i, -1});
      before = k.note;
    }
  }
  return marks;
}

static std::string pattern(const std::vector<Mark> &m) {
  std::string s;
  for (auto &e : m) s += e.note == NOTE_DIT ? '.' : e.note == NOTE_DAH ? '-' : '|';
  return s;
}

static Contact held(int from, int to) { return [=](int t) { return t >= from && t < to; }; }
static bool open(int) { return false; }

static int failures = 0;
static void check(const char *name, bool ok, const std::string &got = "") {
  printf("%s  %s %s\n", ok ? "ok    " : "FEHLER", name, got.c_str());
  if (!ok) failures++;
}
static void expect(const char *name, const std::vector<Mark> &m, const std::string &want) {
  check(name, pattern(m) == want, pattern(m));
}

int main() {
  const int D = 160;  // Punkt bei 15 WPM: 80 ms = 160 Ticks
  { Keyer k; expect("Tippen auf Punkt gibt einen Punkt", run(k, held(10, 40), open, 3000), "."); }
  { Keyer k; expect("Tippen auf Strich gibt einen Strich", run(k, open, held(10, 40), 3000), "-"); }
  {
    Keyer k;
    auto m = run(k, held(10, 10 + 5 * D), open, 3000);
    bool ok = m.size() == 3 && m[0].start == 10;
    for (auto &e : m) ok = ok && e.length == D;
    for (size_t i = 1; ok && i < m.size(); i++) ok = m[i].start - m[i - 1].start == 2 * D;
    check("Gehaltener Punkt: sofortiger Beginn, exakt 1:1", ok, pattern(m));
  }
  {
    Keyer k;
    auto m = run(k, open, held(10, 10 + 5 * D), 3000);
    check("Gehaltener Strich: exakt 3:1", m.size() == 2 && m[0].length == 3 * D &&
          m[1].start - m[0].start == 4 * D, pattern(m));
  }
  // Beide drücken, während des zweiten Elements (Strich) loslassen
  for (int b = 0; b < 2; b++) {
    Keyer k; k.iambicB = b;
    expect(b ? "Iambic B hängt ein Element an" : "Iambic A hört nach dem Element auf",
           run(k, held(10, 10 + 4 * D), held(20, 10 + 4 * D), 4000), b ? ".-." : ".-");
  }
  // Beide drücken und in einem bestimmten Moment beide loslassen, bei 15 und 20 WPM.
  // Der Strich beginnt nach 2 Punktlängen, der zweite Punkt nach 6.
  for (int wpm : {15, 20}) {
    const int d = 1200 * TICKS_PER_MS / wpm;
    auto letGo = [&](double dits) {
      Keyer k; k.setWpm(wpm);
      const int end = 10 + int(dits * d);
      return run(k, held(10, end), held(20, end), 6000);
    };
    expect("Iambic B: früh im Strich losgelassen, kein Punkt mehr", letGo(2.9), ".-");
    expect("Iambic B: spät im Strich losgelassen, noch ein Punkt", letGo(3.7), ".-.");
    expect("Iambic B: früh im Punkt losgelassen, kein Strich mehr", letGo(6.3), ".-.");
    expect("Iambic B: am Ende des Punkts losgelassen, noch ein Strich", letGo(6.9), ".-.-");
  }
  for (int b = 0; b < 2; b++) {
    Keyer k; k.iambicB = b;
    expect("Kurzer Strich während des Punkts wird gemerkt",
           run(k, held(10, 60), held(80, 110), 3000), ".-");
  }
  { Keyer k; k.swapped = true; expect("Vertauscht: Tip gibt Strich", run(k, held(10, 40), open, 3000), "-"); }
  {
    Keyer k; k.paddle = false;
    auto m = run(k, held(10, 210), [](int) { return true; }, 1000);
    check("Straight Key: Ton folgt dem Kontakt, Ring wird ignoriert",
          pattern(m) == "|" && m[0].start == 10 && m[0].length == 200, pattern(m));
  }
  {
    Keyer k; k.paddle = false;
    auto bouncy = [](int t) {
      if (t >= 10 && t < 16) return (t % 2) == 0;
      if (t >= 210 && t < 216) return (t % 2) == 1;
      return t >= 16 && t < 210;
    };
    auto m = run(k, bouncy, open, 1000);
    check("Prellen bis 3 ms gibt genau ein Element", pattern(m) == "|" && m[0].start == 10, pattern(m));
  }
  {
    // Aufzeichnung einer echten Taste beim W: Der Punkt-Kontakt prellt beim Loslassen lange.
    // Zeiten in ms, an denen der Kontakt wechselt, beginnend mit «zu».
    const int tipMs[] = {0, 7, 12, 19, 24, 39, 44, 51, 56, 107, 116, 121, 126, 131};
    auto tip = [&](int t) {
      bool on = false;
      for (int ms : tipMs) if (t >= 10 + ms * TICKS_PER_MS) on = !on;
      return on;
    };
    for (int b = 0; b < 2; b++) {
      Keyer k; k.iambicB = b;
      expect("Prellen beim Loslassen gibt keinen Punkt zu viel",
             run(k, tip, held(10 + 141 * TICKS_PER_MS, 10 + 600 * TICKS_PER_MS), 4000), ".--");
    }
  }
  {
    Debouncer d;
    const int pattern[][2] = {{1, 50}, {0, 24}, {1, 10}, {0, 6}, {1, 10}, {0, 100}, {1, 50}, {0, 100}};
    for (auto &p : pattern) for (int i = 0; i < p[1]; i++) d.update(p[0], true);
    check("Statistik zählt Prellen, aber keinen neuen Druck", d.bounces == 2 && d.longestBounce == 24);
  }
  {
    BounceMeter m;
    std::string seen;
    const int pattern[][2] = {{1, 50}, {0, 40}, {1, 2}, {0, 3}, {1, 9}, {0, 1}, {1, 50}, {0, 7}, {1, 1}, {0, 40}, {1, 9}, {0, 29}, {1, 9}, {0, 30}};
    for (auto &p : pattern) for (int i = 0; i < p[1]; i++) {
      const uint8_t v = m.update(p[0]);
      if (v != BounceMeter::RUNNING) seen += std::to_string(v) + " ";
    }
    check("Prellen: jeder Druck meldet einmal seinen längsten Unterbruch", seen == "0 7 29 ", seen);
  }
  for (int wpm = 10; wpm <= 20; wpm++) {
    Keyer k; k.setWpm(wpm);
    double ms = k.ditTicks / double(TICKS_PER_MS), want = 1200.0 / wpm;
    if (ms - want > 0.26 || want - ms > 0.26) check("Tempo", false, std::to_string(wpm));
  }
  check("Tempo 10-20 WPM auf 0,25 ms genau", true);
  {
    const char *codes[] = {".-", "-...", "-.-.", "-..", ".", "..-.", "--.", "....", "..", ".---", "-.-", ".-..",
      "--", "-.", "---", ".--.", "--.-", ".-.", "...", "-", "..-", "...-", ".--", "-..-", "-.--", "--..",
      "-----", ".----", "..---", "...--", "....-", ".....", "-....", "--...", "---..", "----.",
      "-..-.", "-...-", ".-.-.", "..--.."};
    const std::string want = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/=+?";
    std::string got;
    for (const char *c : codes) {
      Decoder d;
      for (; *c; c++) d.element(*c == '-');
      got += d.silence(3 * D, D);
    }
    check("Zeichentabelle", got == want, got);
  }
  {
    // Stimmen und PWM-Werte, mit derselben Rampe wie auf dem Board
    static uint8_t ramp[81];
    for (int i = 0; i <= 80; i++) ramp[i] = lround(127.5 * (1 - cos(M_PI * i / 80)));
    Voice v; v.step = 600 * 65536UL / 16000; v.level = 127;
    std::vector<int> out;
    v.on = true; for (int i = 0; i < 1600; i++) out.push_back(v.sample(ramp, 80));
    v.on = false; for (int i = 0; i < 200; i++) out.push_back(v.sample(ramp, 80));
    int peak = 0, crossings = 0, jump = 0;
    for (size_t i = 1; i < out.size(); i++) {
      peak = std::max(peak, std::abs(out[i]));
      if (i < 1600 && out[i - 1] < 0 && out[i] >= 0) crossings++;
      jump = std::max(jump, std::abs(out[i] - out[i - 1]));
    }
    check("Stimme: 600 Hz, volle Lautstärke", peak >= 7800 && peak <= 8000 && std::abs(crossings - 60) <= 1,
          std::to_string(peak) + " " + std::to_string(crossings));
    check("Stimme: kein Sprung beim Ein- und Ausschalten, danach Stille",
          jump <= 1950 && std::abs(out[1]) <= 60 && out.back() == 0, std::to_string(jump));

    {
      // Lautstärke wechselt mitten im Ton, zum Beispiel beim Stummschalten durch die App
      int worst = 0;
      for (int before : {0, 127}) {
        Voice s; s.step = 600 * 65536UL / 16000; s.level = before; s.on = true;
        int last = 0;
        for (int i = 0; i < 900; i++) {
          if (i == 40 + before || i == 500) s.level = 127 - s.level;
          if (i == 700) s.on = false;
          const int x = s.sample(ramp, 80); worst = std::max(worst, std::abs(x - last)); last = x;
        }
      }
      check("Lautstärke wechselt nie mitten im Ton", worst <= 1950, std::to_string(worst));
    }
    {
      // Verspätete Berechnung: Der Vorrat überbrückt bis zu drei Abtastwerte, ohne dass sich der Ton ändert
      auto play = [&](int late, int &empty) {
        Voice t; t.step = 680 * 65536UL / 16000; t.level = 127; t.on = true;
        Output o; Buffer b; std::vector<int> x;
        empty = 0;
        for (int tick = 0; tick < 16000; tick++) {
          if (!b.play(o)) empty++;
          for (int i = 0; i < BEATS; i++) x.push_back(o.beat());
          if (tick > 200 && tick % 97 < late) continue;
          while (b.count < Buffer::SIZE) {
            const uint16_t next = outputLevel(t.sample(ramp, 80), 0);
            b.push(next, Output::stepBetween(b.last, next));
          }
        }
        return x;
      };
      int none, few, many;
      const auto clean = play(0, none);
      check("Vorrat: verspätete Werte ändern den Ton nicht", play(3, few) == clean && none == 1 && few == 1, std::to_string(few));
      play(6, many);
      check("Vorrat: leer wird gezählt", many > 100, std::to_string(many));
    }

    // Reinheit am Ausgang, 48 000 Werte pro Sekunde: Anteil neben dem Sinus
    for (int volume : {1, 3, 5, 10}) {
      Voice t; t.step = 600 * 65536UL / 16000; t.level = volume * 127 / 10; t.on = true;
      Output o;
      uint16_t from = OUTPUT_CENTER, to = OUTPUT_CENTER;
      const int N = 3 * 16000;
      std::vector<double> x;
      for (int i = 0; i < 100 + N / 3; i++) {
        const uint16_t next = outputLevel(t.sample(ramp, 80), 0);
        from = to; to = next;
        o.line(from, Output::stepBetween(from, to));
        for (int b = 0; b < BEATS; b++) { const int v = o.beat(); if (i >= 100) x.push_back(v - PWM_STEPS / 2); }
      }
      // Tiefpass bei rund 12 kHz, darüber hört kaum jemand etwas
      const double w = 2 * M_PI * t.step / 65536 / 3;
      std::vector<double> y;
      for (int i = 32; i < N - 32; i++) {
        double sum = 0;
        for (int k = -32; k <= 32; k++) sum += x[i + k] * (k ? sin(M_PI * k / 2) / (M_PI * k) : 0.5) * (0.54 + 0.46 * cos(M_PI * k / 32));
        y.push_back(sum);
      }
      // Sinus und Mittelwert abziehen, zweimal für volle Genauigkeit
      double signal = 0, rest = 0;
      const int M = y.size();
      for (int round = 0; round < 2; round++) {
        double a = 0, b = 0, mean = 0;
        for (int i = 0; i < M; i++) { a += 2 * y[i] * sin(w * i) / M; b += 2 * y[i] * cos(w * i) / M; mean += y[i] / M; }
        for (int i = 0; i < M; i++) y[i] -= a * sin(w * i) + b * cos(w * i) + mean;
        if (round == 0) signal = (a * a + b * b) / 2;
      }
      for (double v : y) rest += v * v / M;
      const double db = 10 * log10(signal / rest);
      check(("Sinus rein genug bei Lautstärke " + std::to_string(volume)).c_str(), db > (volume == 1 ? 38 : 50), std::to_string(db) + " dB");
    }
    {
      Output o; bool ok = true;
      uint16_t from = OUTPUT_CENTER;
      for (int t : {32000, -32000, 0, 32000}) for (int n : {16000, -16000}) {
        const uint16_t to = outputLevel(t, n);
        o.line(from, Output::stepBetween(from, to));
        for (int b = 0; b < BEATS; b++) { const int p = o.beat(); ok = ok && p > 0 && p < PWM_STEPS; }
        from = to;
      }
      check("PWM bleibt auch bei Übersteuerung im Bereich", ok);
      Output q; bool still = true;
      for (int i = 0; i < 100; i++) { q.line(outputLevel(0, 0), 0); for (int b = 0; b < BEATS; b++) still = still && q.beat() == PWM_STEPS / 2; }
      check("Stille ist wirklich still", still);
    }
    Noise n; n.level = 30; long sum = 0; int loudest = 0;
    for (int i = 0; i < 65535; i++) { int x = n.sample(); sum += x; loudest = std::max(loudest, std::abs(x)); }
    n.level = 0;
    check("Rauschen: ohne Gleichanteil, begrenzt, abschaltbar", std::labs(sum / 65535) <= 20 && loudest > 1500 && loudest <= 4000 && n.sample() == 0,
          std::to_string(sum / 65535) + " " + std::to_string(loudest));
  }
  {
    // Verlauf der Status-LED: Zeichen pro 100 ms. o = aus, s = schwach, b = blinkend, H = hell
    auto show = [](StatusLight &l, bool tone, bool app, int ms) {
      std::string s;
      for (int i = 0; i < ms * TICKS_PER_MS; i++) { l.update(tone, app); if (i % (100 * TICKS_PER_MS) == 50) s += "osbH"[l.level]; }
      return s;
    };
    StatusLight l;
    std::string s = show(l, false, false, 2000);
    check("LED ohne App: blinkt einmal pro Sekunde", s == "bbbbbooooobbbbbooooo", s);
    s = show(l, false, true, 500) + show(l, true, true, 200) + show(l, false, true, 200);
    check("LED mit App: schwach, beim Tasten hell", s == "sssssHHss", s);
    s = show(l, true, false, 200) + show(l, false, false, 300) + show(l, true, false, 100) + show(l, false, false, 1300);
    check("LED ohne App: im Takt hell, Blinken erst eine Sekunde danach", s == "HHoooHoooooooooobbb", s);
    StatusLight m; int changes = 0;
    for (int i = 0; i < 20000; i++) changes += m.update(false, true);
    check("LED: Register nur bei einer Änderung geschrieben", changes == 1, std::to_string(changes));
  }
  printf(failures ? "\n%d Fehler\n" : "\nAlles in Ordnung\n", failures);
  return failures != 0;
}
