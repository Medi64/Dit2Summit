// Measuring program (only with -D MESSUNG): how many voices can the board handle at the same time?
// Sound, keyer and output are exactly those of the normal program, only with more voices.
#pragma once

const uint8_t MOST = 12;               // this many voices are prepared
const uint8_t LATE_LIMIT = 40;         // this many late values, then a step is aborted
volatile uint8_t inUse = 3;            // voices that are being calculated at the moment
volatile bool probing = false, probeTone = false, aborted = false;
volatile uint8_t lateInStep = 0;

// Calculates only the voices in use, without a loop, like the normal program
template <uint8_t N>
struct Mix {
  static FAST_INLINE int16_t sum(Voice *v, uint8_t used, const uint8_t *table, uint8_t most) {
    if (used == 0) return 0;
    int16_t s = v->sample(table, most);
    return s + Mix<N - 1>::sum(v + 1, used - 1, table, most);
  }
};
template <>
struct Mix<0> {
  static FAST_INLINE int16_t sum(Voice *, uint8_t, const uint8_t *, uint8_t) { return 0; }
};

// In the sound interrupt after a late value. Without this brake, too many voices would keep
// the rest of the program from ever running, and the board could no longer be reached by USB.
FAST_INLINE void brake() {
  if (!probing || aborted) return;
  if (++lateInStep >= LATE_LIMIT) {
    aborted = true;
    inUse = 0;
  }
}
