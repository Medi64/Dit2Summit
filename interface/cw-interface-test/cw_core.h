// Keyer, debouncing and character recognition without any Arduino dependency.
// This way the logic can also be tested on a computer.
#pragma once
#include <stdint.h>
#include "sine_table.h"

// The keyer works in steps of 0.5 ms.
const uint16_t TICKS_PER_MS = 2;
const uint8_t DEBOUNCE_TICKS = 5 * TICKS_PER_MS;
#ifndef RELEASE_TICKS
const uint8_t RELEASE_TICKS = 15 * TICKS_PER_MS;
#endif

const uint8_t NOTE_DIT = 60;
const uint8_t NOTE_DAH = 61;
const uint8_t NOTE_STRAIGHT = 62;

// Straight key: the first change takes effect at once, then the contact is locked
// for 5 ms. After the lock, the actual state is adopted.
// Paddle: closing takes effect at once, opening only after 15 ms without interruption. A
// paddle often bounces for a long time when released, and every rebound would otherwise count
// as a new press and add an extra element.
struct Debouncer {
  bool closed = false;
  uint8_t timer = 0;
  // Statistics for the paddle: interruptions shorter than the 15 ms
  uint16_t bounces = 0;
  uint8_t longestBounce = 0;

  bool update(bool raw, bool paddle) {
    if (paddle) {
      if (raw) {
        if (timer > 0) {
          bounces++;
          if (timer > longestBounce) longestBounce = timer;
        }
        closed = true;
        timer = 0;
      } else if (closed && ++timer >= RELEASE_TICKS) {
        closed = false;
        timer = 0;
      }
      return closed;
    }
    if (timer > 0) timer--;
    if (timer == 0 && raw != closed) {
      closed = raw;
      timer = DEBOUNCE_TICKS;
    }
    return closed;
  }
};

// Measures the longest interruption of every key press, independent of key type and debouncing. A
// press ends when the contact has been open for as long as the paddle needs for debouncing.
struct BounceMeter {
  static const uint8_t RUNNING = 255;
  bool pressed = false;
  uint8_t open = 0, longest = 0;

  // At the end of a press, returns the longest interruption in steps of 0.5 ms, otherwise RUNNING
  uint8_t update(bool raw) {
    if (raw) {
      if (!pressed) longest = 0;
      else if (open > longest) longest = open;
      pressed = true;
      open = 0;
    } else if (pressed && ++open >= RELEASE_TICKS) {
      pressed = false;
      open = 0;
      return longest;
    }
    return RUNNING;
  }
};

// Iambic B: a held opposite contact only counts after this share of the current
// element. Whoever releases earlier gets no extra element. At 0 % it would count from the
// start, at 100 % it would be Iambic A.
const uint8_t LATCH_DIT_PERCENT = 75;
const uint8_t LATCH_DAH_PERCENT = 45;

struct Keyer {
  // Settings
  uint16_t ditTicks = 1200 * TICKS_PER_MS / 15;
  bool iambicB = true;
  bool swapped = false;
  bool paddle = true;

  // Output: 0 = no tone, otherwise the note of the current element
  uint8_t note = 0;
  // True in the step in which an element starts from rest
  bool freshStart = false;

  void setWpm(uint8_t wpm) { ditTicks = (1200 * TICKS_PER_MS + wpm / 2) / wpm; }

  void reset() {
    note = 0;
    phase = IDLE;
    memDit = memDah = false;
    prevDit = prevDah = true;  // contacts that are already closed do not count as new
  }

  void tick(bool tip, bool ring) {
    freshStart = false;
    if (!paddle) {
      uint8_t next = tip ? NOTE_STRAIGHT : 0;
      freshStart = next && !note;
      note = next;
      return;
    }

    const bool dit = swapped ? ring : tip;
    const bool dah = swapped ? tip : ring;
    const bool newDit = dit && !prevDit;
    const bool newDah = dah && !prevDah;
    prevDit = dit;
    prevDah = dah;

    if (phase == ELEMENT) {
      // Remember the opposite contact: always when newly pressed, with B also when held, but only towards the end.
      const bool holdCounts = iambicB && remaining <= latchFrom;
      if (lastWasDah) {
        if (newDit || (holdCounts && dit)) memDit = true;
      } else {
        if (newDah || (holdCounts && dah)) memDah = true;
      }
      if (--remaining == 0) {
        note = 0;
        phase = GAP;
        remaining = ditTicks;
      }
      return;
    }

    if (phase == GAP) {
      if (newDit) memDit = true;
      if (newDah) memDah = true;
      if (--remaining > 0) return;
      const bool wantDit = dit || memDit;
      const bool wantDah = dah || memDah;
      if (wantDit || wantDah) {
        start(lastWasDah ? !wantDit : wantDah);
      } else {
        phase = IDLE;
      }
      return;
    }

    if (dit || dah) {
      start(!dit);
      freshStart = true;
    }
  }

 private:
  enum Phase : uint8_t { IDLE, ELEMENT, GAP };
  Phase phase = IDLE;
  uint16_t remaining = 0;
  uint16_t latchFrom = 0;
  bool lastWasDah = false;
  bool memDit = false, memDah = false;
  bool prevDit = false, prevDah = false;

  void start(bool isDah) {
    lastWasDah = isDah;
    if (isDah) memDah = false; else memDit = false;
    note = isDah ? NOTE_DAH : NOTE_DIT;
    phase = ELEMENT;
    remaining = isDah ? 3 * ditTicks : ditTicks;
    latchFrom = (uint32_t)remaining * (100 - (isDah ? LATCH_DAH_PERCENT : LATCH_DIT_PERCENT)) / 100;
  }
};

// Runs 16,000 times per second and must therefore do without a function call.
#define FAST_INLINE inline __attribute__((always_inline))

// Sine at position at (65536 = one period) times amp / 256. The top 10 bits of at
// select the table value. In assembler on the board, the compiler needs three times as long for it.
FAST_INLINE int16_t sineTimes(uint16_t at, uint8_t amp) {
#ifdef __AVR__
  int16_t out;
  asm("mov r30, %A[at] \n swap r30 \n lsr r30 \n andi r30, 6 \n"
      "ldi r31, 8 \n mul %B[at], r31 \n or r30, r0 \n mov r31, r1 \n"
      "subi r30, lo8(-(%[table])) \n sbci r31, hi8(-(%[table])) \n"
      "lpm %A[out], Z+ \n lpm %B[out], Z \n"
      "mul %A[out], %[amp] \n mov r30, r1 \n"
      "mulsu %B[out], %[amp] \n movw %A[out], r0 \n clr r1 \n"
      "add %A[out], r30 \n adc %B[out], r1 \n"
      : [out] "=&a"(out)
      : [at] "r"(at), [amp] "a"(amp), [table] "i"(sineTable)
      : "r0", "r30", "r31");
  return out;
#else
  const int16_t sine = sineTable[at >> 6];
  return (int8_t)(sine >> 8) * amp + (((sine & 255) * amp) >> 8);
#endif
}

// Status LED. Bright in time with the key, otherwise dim while the app is connected, or blinking
// slowly without the app. It never shows callsigns from the computer, or you could read them off.
struct StatusLight {
  enum : uint8_t { OFF, STEADY, BLINK, BRIGHT };
  static const uint16_t HALF = 500 * TICKS_PER_MS;  // one second per blink
  uint16_t left = 2 * HALF;                         // lit in the first half
  uint8_t level = OFF;

  // Once per tick. true if the brightness changes.
  bool update(bool tone, bool connected) {
    uint8_t next;
    if (tone) {
      next = BRIGHT;
      left = 4 * HALF;  // dark for one second afterwards, or the blinking would look like a character
    } else if (connected) {
      next = STEADY;
      left = 2 * HALF;
    } else {
      next = left > HALF && left <= 2 * HALF ? BLINK : OFF;
      if (--left == 0) left = 2 * HALF;
    }
    if (next == level) return false;
    level = next;
    return true;
  }
};

// One voice for tones sent by the app: callsigns and interfering stations.
struct Voice {
  volatile uint16_t step = 0;  // pitch
  volatile uint8_t level = 0;  // 0-127
  volatile bool on = false;
  uint16_t phase = 0;
  uint8_t ramp = 0;

  uint8_t amp = 0;
  uint8_t loud = 0;  // volume of the current tone

  // Next sample, at most SINE_PEAK. rampTable has rampMax + 1 values.
  // A new volume only applies from the next tone on. In the middle of a tone it would cause a jump, and so a click.
  FAST_INLINE int16_t sample(const uint8_t *rampTable, uint8_t rampMax) {
    uint8_t r = ramp;
    if (on) {
      if (r < rampMax) {
        if (r == 0) {
          phase = 0;
          loud = level;
        }
        ramp = ++r;
        amp = ((uint16_t)rampTable[r] * loud) >> 7;
      }
    } else {
      if (r == 0) return 0;
      ramp = --r;
      amp = ((uint16_t)rampTable[r] * loud) >> 7;
    }
    const uint16_t at = phase + step;
    phase = at;
    return sineTimes(at, amp);
  }
};

// Band noise: random sequence with two low-pass filters at about 730 and 1200 Hz (16,000 values per
// second). The second one removes the treble like a 4.7 µF capacitor on the headphones.
struct Noise {
  volatile uint8_t level = 0;  // 0-127
  uint16_t state = 0xACE1;
  int16_t low = 0, soft = 0;

  FAST_INLINE int16_t sample() {
    const uint8_t loud = level;
    if (loud == 0) return 0;
    state = state * 25173U + 13849U;
    low += (((int16_t)state >> 1) - low) >> 2;
    const int16_t d = (low - soft) >> 2;
    soft += d + (d >> 1);
    // soft * loud / 128
    return ((int8_t)(soft >> 8) * loud + (int16_t)((uint16_t)((uint8_t)soft * loud) >> 8)) * 2;
  }
};

// Limits the sum of all tones and brings it to the scale of the output:
// 64 per PWM step, the middle at PWM_STEPS / 2.
const uint16_t PWM_STEPS = 1000;
const uint16_t OUTPUT_CENTER = PWM_STEPS / 2 * 64;

inline int16_t limitTone(int16_t v) {
  const int16_t most = SINE_PEAK - 32;
  return v > most ? most : v < -most ? -most : v;
}

inline uint16_t outputLevel(int16_t tones, int16_t noise) {
  return OUTPUT_CENTER + 4 * limitTone(limitTone(tones) + noise);
}

// Outputs three PWM values between two samples, on a straight line between them.
// What is lost when rounding to a PWM step goes into the next value. This puts
// most of the errors above the audible range.
const uint8_t BEATS = 3;

struct Output {
  uint16_t level = OUTPUT_CENTER;
  int16_t step = 0;
  uint8_t carry = 0;

  // Once per sample: starts a new line at "from", newStep is the change per PWM value
  inline void line(uint16_t from, int16_t newStep) {
    level = from;
    step = newStep;
  }
  static inline int16_t stepBetween(uint16_t from, uint16_t to) {
    // Distance / 3, calculated as half the distance * 171 / 256
    const int16_t half = (to >> 1) - (from >> 1);
    return (int8_t)(half >> 8) * 171 + (uint8_t)(((uint8_t)half * 171) >> 8);
  }

  // Three times per sample: next PWM value, 0 to PWM_STEPS. On the board, the interrupt
  // calculates the same in assembler, so make changes in both places.
  inline uint16_t beat() {
    const uint16_t sum = level + carry;
    carry = sum & 63;
    level += step;
    return sum >> 6;
  }
};

// Buffer of finished samples between calculation and output. If the calculation is late,
// for example because USB needs time, the sound continues without clicks. Delay: about 0.2 ms.
struct Buffer {
  static const uint8_t SIZE = 4;  // power of two
  uint16_t from[SIZE];
  int16_t step[SIZE];
  uint8_t head = 0, tail = 0;
  volatile uint8_t count = 0;
  uint16_t last = OUTPUT_CENTER;

  // Call both functions only with interrupts disabled
  inline void push(uint16_t next, int16_t nextStep) {
    from[head] = last;
    step[head] = nextStep;
    last = next;
    head = (head + 1) & (SIZE - 1);
    count = count + 1;
  }
  // false: buffer empty, the last value stays
  inline bool play(Output &output) {
    if (count == 0) {
      output.step = 0;
      return false;
    }
    output.line(from[tail], step[tail]);
    tail = (tail + 1) & (SIZE - 1);
    count = count - 1;
    return true;
  }
};

// Converts elements into characters, only for checking in the serial monitor.
struct Decoder {
  uint8_t code = 1;
  bool wordOpen = false;

  void element(bool isDah) {
    if (code < 128) code = (code << 1) | (isDah ? 1 : 0);
  }

  // Call after every pause. Returns a character, a space or 0.
  char silence(uint32_t ticks, uint16_t ditTicks) {
    if (code > 1 && ticks >= 2UL * ditTicks) {
      const char c = lookup(code);
      code = 1;
      wordOpen = true;
      return c;
    }
    if (code == 1 && wordOpen && ticks >= 5UL * ditTicks) {
      wordOpen = false;
      return ' ';
    }
    return 0;
  }

  static char lookup(uint8_t code) {
    static const char letters[] = "**ETIANMSURWDKGOHVF*L*PJBXCYZQ**";
    if (code < 32) return letters[code];
    switch (code) {
      case 47: return '1';
      case 39: return '2';
      case 35: return '3';
      case 33: return '4';
      case 32: return '5';
      case 48: return '6';
      case 56: return '7';
      case 60: return '8';
      case 62: return '9';
      case 63: return '0';
      case 50: return '/';
      case 49: return '=';
      case 42: return '+';
      case 76: return '?';
    }
    return '*';
  }
};
