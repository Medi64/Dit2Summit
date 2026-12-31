// Dit2Summit interface: key, keyer and sidetone
// For Arduino Micro and Pro Micro (both ATmega32U4, 5 V/16 MHz or 3.3 V/8 MHz)
//
// D2 = tip (dit or straight key), D3 = ring (dah), GND = sleeve
// D9 = sound (PWM with 1000 steps, timer 4), through 1 kOhm to a piezo or headphones
// D6 = status LED through 1 kOhm to GND, optional (PWM from the same timer 4, channel D)
//
// Keyer and sound run entirely in a timer interrupt. Whatever the computer
// does on USB can therefore not hold up the sound.

#include <MIDIUSB.h>
#include <math.h>
#include "cw_core.h"
#ifdef MESSUNG
#include "messung.h"
#endif

#ifndef __AVR_ATmega32U4__
#error "Wrong board selected: an Arduino Micro or Pro Micro (ATmega32U4) is required."
#endif

const uint8_t PIN_TIP = 2;
const uint8_t PIN_RING = 3;
const uint8_t PIN_TONE = 9;

const uint8_t NOTE_RING = 63;
const uint8_t NOTE_VOICE = 64;  // 64 = callsign, 65 and 66 = interfering stations, from the computer
#ifdef MESSUNG
const uint8_t VOICES = MOST;
#else
const uint8_t VOICES = 3;
#endif
const uint8_t VERSION = 4;  // for the app: from 2 on, the board plays callsigns, from 3 on, it reports contact bounce, from 4 on, status LED
const uint8_t LOG_TIP = 1;  // only for the log, is not sent by MIDI
// 16,000 samples per second at 16 MHz, 8000 at 8 MHz
const uint16_t SAMPLE_RATE = F_CPU / 1000;
const uint8_t SAMPLES_PER_TICK = SAMPLE_RATE / 1000 / TICKS_PER_MS;
const uint8_t RAMP_SAMPLES = SAMPLE_RATE / 125;  // 8 ms

// ---- Shared by the interrupt and loop() ----

struct Event {
  uint8_t note;
  bool on;
  uint32_t tick;
};

const uint8_t QUEUE_SIZE = 32;  // power of two
volatile Event queue[QUEUE_SIZE];
volatile uint8_t queueHead = 0;
volatile uint8_t queueTail = 0;

Keyer keyer;
Debouncer tipContact, ringContact;
BounceMeter tipMeter, ringMeter;
volatile uint8_t tipBounce = BounceMeter::RUNNING, ringBounce = BounceMeter::RUNNING;  // still to be reported
volatile uint32_t tickCount = 0;
Voice voices[VOICES];
Voice sidetone;
Output output;
Buffer buffer;
Noise noise;

StatusLight light;
volatile bool appConnected = false;
// Brightness of the LED from 0 to PWM_STEPS - 1, in the order of StatusLight
const uint16_t LIGHT_LEVELS[] = {0, 40, 250, PWM_STEPS - 1};

volatile uint32_t tipEdge = 0, ringEdge = 0;
volatile uint16_t latencyCount = 0;
volatile uint16_t latencyMax = 0;
volatile uint16_t latencyOver = 0;  // measurements above 5 ms
volatile bool logging = false;
volatile uint32_t latencySum = 0;
volatile uint16_t cyclesMax = 0;  // longest interrupt in clock cycles
volatile uint16_t overruns = 0;

uint8_t rampTable[RAMP_SAMPLES + 1];

// ---- Interrupts ----

// Remembers the first contact closure for the measurement and then switches itself off. Otherwise a
// bouncing contact triggers hundreds of interrupts and leaves no time for the sound.
// keyerTick() switches it on again as soon as the contact is open. D2 = INT1, D3 = INT0.
void onTipEdge() {
  EIMSK &= ~_BV(INT1);
  const uint32_t now = micros();
  if (now - tipEdge > 5000) tipEdge = now;
}

void onRingEdge() {
  EIMSK &= ~_BV(INT0);
  const uint32_t now = micros();
  if (now - ringEdge > 5000) ringEdge = now;
}

void pushEvent(uint8_t note, bool on) {
  const uint8_t next = (queueHead + 1) & (QUEUE_SIZE - 1);
  if (next == queueTail) return;  // full: the message is lost, the sound is not
  queue[queueHead].note = note;
  queue[queueHead].on = on;
  queue[queueHead].tick = tickCount;
  queueHead = next;
}

// Directly through the registers, because analogWrite() and digitalWrite() would change timer 4, which makes the sound.
// The sound output uses TC4H too, so no interrupt may come in between. This takes less than 1 µs.
void showLight(uint8_t level) {
  if (level == StatusLight::OFF) {
    DDRD &= ~_BV(PD7);  // D6 disconnected: the value 0 would still give short pulses
    return;
  }
  const uint16_t value = LIGHT_LEVELS[level];
  const uint8_t high = value >> 8, low = value & 0xFF;
  noInterrupts();
  TC4H = high;
  OCR4D = low;
  interrupts();
  DDRD |= _BV(PD7);
}

// Runs with interrupts enabled, so that the sound does not have to wait for the keyer.
void keyerTick() {
  tickCount++;
  const bool tipBefore = tipContact.closed;
  const bool tipRaw = !(PIND & _BV(PD1));  // D2
  const bool tip = tipContact.update(tipRaw, keyer.paddle);
  const bool ringBefore = ringContact.closed;
  const bool ringRaw = !(PIND & _BV(PD0));  // D3
  const bool ring = ringContact.update(ringRaw, keyer.paddle);
  const uint8_t tipDone = tipMeter.update(tipRaw), ringDone = ringMeter.update(ringRaw);
  if (tipDone != BounceMeter::RUNNING) tipBounce = tipDone;
  if (ringDone != BounceMeter::RUNNING) ringBounce = ringDone;
  if (logging && tip != tipBefore) pushEvent(LOG_TIP, tip);
  if (ring != ringBefore) pushEvent(NOTE_RING, ring);
  if (!tip && !(EIMSK & _BV(INT1))) {
    EIFR = _BV(INTF1);
    EIMSK |= _BV(INT1);
  }
  if (!ring && !(EIMSK & _BV(INT0))) {
    EIFR = _BV(INTF0);
    EIMSK |= _BV(INT0);
  }

  const uint8_t before = keyer.note;
  keyer.tick(tip, ring);
  if (light.update(keyer.note != 0, appConnected)) showLight(light.level);
  if (keyer.note == before) return;
  if (before) pushEvent(before, false);
  if (keyer.note) pushEvent(keyer.note, true);

  if (keyer.freshStart) {
    const bool fromRing = keyer.paddle && (keyer.note == NOTE_DAH) != keyer.swapped;
    noInterrupts();
    const uint32_t edge = fromRing ? ringEdge : tipEdge;
    interrupts();
    const uint32_t us = micros() - edge;
    const uint16_t capped = us > 65535 ? 65535 : us;
    if (latencyCount < 65535) {
      latencyCount++;
      latencySum += capped;
    }
    if (capped > latencyMax) latencyMax = capped;
    if (capped > 5000) latencyOver++;
  }
}

// Three times per sample, always shortly after the start of a PWM period. The new value applies
// from the next period on, so the exact moment within the interrupt does not matter.
// Assembler, because it runs 48,000 times per second. Equivalent to output.beat().
ISR(TIMER4_OVF_vect, ISR_NAKED) {
  asm volatile(
      "push r24 \n in r24, __SREG__ \n push r24 \n push r25 \n push r30 \n"
      // sum = level + carry
      "lds r24, %[level] \n lds r25, %[level]+1 \n lds r30, %[carry] \n"
      "add r24, r30 \n brcc 1f \n inc r25 \n 1: \n"
      // carry = sum & 63
      "mov r30, r24 \n andi r30, 63 \n sts %[carry], r30 \n"
      // PWM = sum / 64
      "clr r30 \n lsl r24 \n rol r25 \n rol r30 \n lsl r24 \n rol r25 \n rol r30 \n"
      "sts %[high], r30 \n sts %[low], r25 \n"
      // level += step
      "lds r24, %[level] \n lds r25, %[step] \n add r24, r25 \n sts %[level], r24 \n"
      "lds r24, %[level]+1 \n lds r25, %[step]+1 \n adc r24, r25 \n sts %[level]+1, r24 \n"
      "pop r30 \n pop r25 \n pop r24 \n out __SREG__, r24 \n pop r24 \n reti \n"
      :
      : [level] "i"(&output.level), [step] "i"(&output.step), [carry] "i"(&output.carry),
        [high] "i"(_SFR_MEM_ADDR(TC4H)), [low] "i"(_SFR_MEM_ADDR(OCR4B)));
}

// Once per sample. Outputs a finished value and then refills the buffer. The calculation
// runs with interrupts enabled, so that the output never waits.
ISR(TIMER3_COMPA_vect) {
  static uint8_t divider = 0, keyerDue = 0;
  static bool toneBusy = false, keyerBusy = false;

#ifdef MESSUNG
  if (!buffer.play(output)) {
    overruns++;
    brake();
  }
#else
  if (!buffer.play(output)) overruns++;
#endif
  if (++divider == SAMPLES_PER_TICK) {
    divider = 0;
    keyerDue++;
  }
  if (toneBusy) return;
  toneBusy = true;
  while (buffer.count < Buffer::SIZE) {
    interrupts();
#ifdef MESSUNG
    sidetone.on = keyer.note != 0 || probeTone;
    int16_t tones = sidetone.sample(rampTable, RAMP_SAMPLES);
    tones += Mix<MOST>::sum(voices, inUse, rampTable, RAMP_SAMPLES);
#else
    sidetone.on = keyer.note != 0;
    int16_t tones = sidetone.sample(rampTable, RAMP_SAMPLES);
    tones += voices[0].sample(rampTable, RAMP_SAMPLES);
    tones += voices[1].sample(rampTable, RAMP_SAMPLES);
    tones += voices[2].sample(rampTable, RAMP_SAMPLES);
#endif
    const uint16_t next = outputLevel(tones, noise.sample());
    const int16_t step = Output::stepBetween(buffer.last, next);
    noInterrupts();
    buffer.push(next, step);
  }
  // Clock cycles since the trigger, including interruptions
  const uint16_t used = TCNT3;
  if (!(TIFR3 & _BV(OCF3A)) && used > cyclesMax) cyclesMax = used;
  toneBusy = false;

  if (keyerBusy) return;
  keyerBusy = true;
  while (keyerDue) {
    keyerDue--;
    interrupts();
    keyerTick();
    noInterrupts();
  }
  keyerBusy = false;
}

// ---- Settings ----

uint8_t wpm = 15;
uint16_t toneHz = 650;
uint8_t volume = 5;

void setWpm(int v) {
  wpm = constrain(v, 10, 20);
  noInterrupts();
  keyer.setWpm(wpm);
  interrupts();
}

uint16_t stepFor(uint16_t hz) { return (uint32_t)hz * 65536UL / SAMPLE_RATE; }

void setTone(int hz) {
  toneHz = constrain(hz, 500, 800);
  const uint16_t step = stepFor(toneHz);
  noInterrupts();
  sidetone.step = step;
  interrupts();
}

void setVolume(int v) {
  volume = constrain(v, 0, 10);
  sidetone.level = volume * 127 / 10;
}

void setVoice(uint8_t index, uint8_t level) {
  if (index >= VOICES) return;
  if (level) voices[index].level = level;
  voices[index].on = level > 0;
}

void setVoiceTone(uint8_t index, uint16_t hz) {
  const uint16_t step = stepFor(hz);
  noInterrupts();
  voices[index].step = step;
  interrupts();
}

void silenceVoices() {
  for (Voice &voice : voices) voice.on = false;
  noise.level = 0;
}

void setPaddle(bool paddle) {
  noInterrupts();
  if (keyer.note) pushEvent(keyer.note, false);
  keyer.paddle = paddle;
  tipContact.timer = ringContact.timer = 0;
  keyer.reset();
  interrupts();
}

void setSwapped(bool swapped) {
  noInterrupts();
  if (keyer.note) pushEvent(keyer.note, false);
  keyer.swapped = swapped;
  keyer.reset();
  interrupts();
}

void clearLatency() {
  noInterrupts();
  latencyCount = 0;
  latencyMax = 0;
  latencyOver = 0;
  latencySum = 0;
  cyclesMax = 0;
  overruns = 0;
  tipContact.bounces = ringContact.bounces = 0;
  tipContact.longestBounce = ringContact.longestBounce = 0;
  interrupts();
}

// ---- USB-MIDI ----

void sendMidi(uint8_t status, uint8_t data1, uint8_t data2) {
  // If nothing on the computer is reading, sending waits up to 250 ms.
  // Then pause for 2 seconds, so that the display does not stall.
  static bool paused = false;
  static uint32_t pausedAt = 0;
  if (paused && millis() - pausedAt < 2000) return;
  paused = false;

  const uint32_t start = millis();
  midiEventPacket_t packet = {(uint8_t)(status >> 4), status, data1, data2};
  MidiUSB.sendMIDI(packet);
  MidiUSB.flush();
  if (millis() - start > 50) {
    paused = true;
    pausedAt = millis();
  }
}

void sendNote(uint8_t note, bool on) { sendMidi(on ? 0x90 : 0x80, note, on ? 127 : 0); }

// Bounce of every key press: CC 117 tip, CC 118 ring, longest interruption in units of 0.5 ms
void sendBounce(uint8_t controller, volatile uint8_t &bounce) {
  const uint8_t value = bounce;
  if (value == BounceMeter::RUNNING) return;
  bounce = BounceMeter::RUNNING;
  sendMidi(0xB0, controller, value);
}

void readMidi() {
  static uint32_t lastPacket = 0, lastAlive = 0;
  static uint8_t aliveSeconds = 0;
  midiEventPacket_t packet;
  while ((packet = MidiUSB.read()).header != 0) {
    const uint8_t value = packet.byte3;
    // Sign of life from the app: valid for this many seconds, 0 means closed. It does not count as playback,
    // or an interrupted tone would keep sounding as long as the app runs.
    if (packet.byte1 == 0xB0 && packet.byte2 == 29) {
      lastAlive = millis();
      aliveSeconds = value;
      continue;
    }
    lastPacket = millis();
    if (packet.byte1 == 0x90 || packet.byte1 == 0x80) {
      setVoice(packet.byte2 - NOTE_VOICE, packet.byte1 == 0x90 ? value : 0);
      continue;
    }
    if (packet.byte1 != 0xB0) continue;  // Control Change, channel 1
    switch (packet.byte2) {
      case 7: setVolume(value); break;
      case 20: setWpm(value); break;
      case 21: setTone(value * 10); break;
      case 22: keyer.iambicB = value != 0; break;
      case 23: setSwapped(value != 0); break;
      case 24:
        setPaddle(value != 0);
        sendMidi(0xB0, 119, VERSION);
        sendNote(NOTE_RING, ringContact.closed);
        break;
      case 25: case 26: case 27: setVoiceTone(packet.byte2 - 25, value * 10); break;
      case 28: noise.level = value; break;
      case 123: silenceVoices(); break;
    }
  }
  if (aliveSeconds && millis() - lastAlive > aliveSeconds * 1000UL) aliveSeconds = 0;
  appConnected = aliveSeconds > 0;
  // If the app stops in the middle of playback, no tone should keep sounding.
  if (millis() - lastPacket > 3000) silenceVoices();
}

// ---- Serial monitor ----

void printBounces(const __FlashStringHelper *name, const Debouncer &contact) {
  noInterrupts();
  const uint16_t bounces = contact.bounces;
  const uint8_t longest = contact.longestBounce;
  interrupts();
  Serial.print(name);
  Serial.print(bounces);
  Serial.print(F("-mal, laengster Unterbruch "));
  Serial.print(longest / (float)TICKS_PER_MS, 1);
  Serial.println(F(" ms"));
}

// Reads the pin itself: at rest it is on half of the time. 0 or 100 % means that
// the PWM does not get out.
uint8_t outputPercent() {
  uint16_t high = 0;
  for (uint16_t i = 0; i < 5000; i++) high += (PINB >> PB5) & 1;
  return high / 50;
}

void printStatus() {
  noInterrupts();
  const uint16_t count = latencyCount;
  const uint16_t worst = latencyMax;
  const uint16_t over = latencyOver;
  const uint32_t sum = latencySum;
  const uint16_t cycles = cyclesMax;
  const uint16_t late = overruns;
  interrupts();

  Serial.println();
  Serial.print(keyer.paddle ? F("Paddle, Iambic ") : F("Straight Key"));
  if (keyer.paddle) Serial.print(keyer.iambicB ? 'B' : 'A');
  if (keyer.paddle && keyer.swapped) Serial.print(F(", vertauscht"));
  Serial.print(F(" | "));
  Serial.print(wpm);
  Serial.print(F(" WPM | "));
  Serial.print(toneHz);
  Serial.print(F(" Hz | Lautstaerke "));
  Serial.print(volume);
  Serial.print(F(" | Ton Fassung 9 | Pin 9: "));
  Serial.print(outputPercent());
  Serial.println(F(" % ein"));
  if (logging) Serial.println(F("Protokoll ein: Zeiten in ms seit der letzten Zeile"));
  Serial.print(F("Rechenzeit fuer den Ton: hoechstens "));
  Serial.print(cycles / (F_CPU / SAMPLE_RATE / 100));
  Serial.print(F(" %, zu spaet: "));
  Serial.println(late);
  Serial.print(F("Kontakt bis Tonbeginn: "));
  if (count == 0) {
    Serial.println(F("noch keine Messung"));
    return;
  }
  Serial.print(F("Mittel "));
  Serial.print(sum / count / 1000.0, 2);
  Serial.print(F(" ms, Maximum "));
  Serial.print(worst / 1000.0, 2);
  Serial.print(F(" ms, "));
  Serial.print(count);
  Serial.print(F(" Messungen, davon ueber 5 ms: "));
  Serial.println(over);
  if (keyer.paddle) {
    printBounces(F("Prellen Tip:  "), tipContact);
    printBounces(F("Prellen Ring: "), ringContact);
  }
}

void printHelp() {
  Serial.println();
  Serial.println(F("CW-Trainer Interface-Test. Befehl eingeben und Enter:"));
  Serial.println(F("  s = Straight Key   p = Paddle   x = Punkt/Strich vertauschen"));
  Serial.println(F("  a = Iambic A       b = Iambic B"));
  Serial.println(F("  w15 = Tempo 10-20  t600 = Tonhoehe 500-800  v5 = Lautstaerke 0-10"));
  Serial.println(F("  i = Messwerte      n = Messung neu beginnen h = Hilfe"));
  Serial.println(F("  l = Protokoll der Kontakte ein/aus"));
}

void runCommand(const char *line) {
  const int value = atoi(line + 1);
  switch (line[0]) {
    case 's': setPaddle(false); clearLatency(); break;
    case 'p': setPaddle(true); clearLatency(); break;
    case 'x': setSwapped(!keyer.swapped); clearLatency(); break;
    case 'a': keyer.iambicB = false; break;
    case 'b': keyer.iambicB = true; break;
    case 'w': setWpm(value); break;
    case 't': setTone(value); break;
    case 'v': setVolume(value); break;
    case 'n': clearLatency(); break;
    case 'i': break;
    case 'l': logging = !logging; break;
#ifdef MESSUNG
    case 'm': measureVoices(); return;
#endif
    default: printHelp(); break;
  }
  printStatus();
}

void readSerial() {
  static char line[8];
  static uint8_t length = 0;
  while (Serial.available()) {
    const char c = Serial.read();
    if (c == '\n' || c == '\r') {
      line[length] = 0;
      if (length > 0) runCommand(line);
      length = 0;
    } else if (length < sizeof(line) - 1) {
      line[length++] = tolower(c);
    }
  }
}

#ifdef MESSUNG
// ---- Measurement ----

uint16_t freeBase = 1;

// Counts how often a small task fits into ms milliseconds. The more the sound calculates, the fewer times.
uint16_t spare(uint8_t ms) {
  const uint32_t start = micros();
  const uint32_t length = ms * 1000UL;
  uint16_t rounds = 0;
  while (micros() - start < length) rounds++;
  return rounds;
}

// The same without sound, for comparison
void calibrate() {
  const uint8_t tone = TIMSK3, pwm = TIMSK4;
  TIMSK3 = 0;
  TIMSK4 = 0;
  uint32_t sum = 0;
  for (uint8_t i = 0; i < 50; i++) sum += spare(6);
  freeBase = sum / 50;
  TIFR3 = _BV(OCF3A);
  TIFR4 = _BV(TOV4);
  TIMSK4 = pwm;
  TIMSK3 = tone;
}

uint8_t loadPercent(uint32_t rounds, uint8_t windows) {
  const uint32_t all = (uint32_t)freeBase * windows;
  return rounds >= all ? 0 : 100 - rounds * 100 / all;
}

void allTones(uint8_t count, bool on) {
  probeTone = on;
  for (uint8_t i = 0; i < count; i++) voices[i].on = on;
}

void printPercent(uint8_t value) {
  if (value < 100) Serial.print(' ');
  if (value < 10) Serial.print(' ');
  Serial.print(value);
  Serial.print(F(" %"));
}

// All voices and the sidetone start at the same time, which is the hardest case.
// Returns false if the board can no longer keep up.
bool probe(uint8_t count) {
  for (uint8_t i = 0; i < count; i++) {
    voices[i].level = 2;  // quiet, the computing time stays the same
    setVoiceTone(i, 450 + 37 * i);
  }
  lateInStep = 0;
  aborted = false;
  inUse = count;
  delay(20);
  clearLatency();
  probing = true;

  const uint8_t ROUNDS = 40;
  uint32_t rising = 0, held = 0;
  uint8_t done = 0;
  while (done < ROUNDS && !aborted) {
    allTones(count, true);
    rising += spare(6);  // the rise takes 8 ms
    delay(6);
    held += spare(6);
    allTones(count, false);
    delay(16);
    done++;
  }
  probing = false;
  allTones(MOST, false);
  noInterrupts();
  const uint16_t late = overruns;
  interrupts();
  const bool failed = aborted;
  inUse = 3;

  if (count < 10) Serial.print(' ');
  Serial.print(count);
  Serial.print(F(" Stimmen   "));
  if (failed) {
    Serial.println(F("zu viel, abgebrochen"));
    delay(50);
    return false;
  }
  const uint8_t top = loadPercent(rising, done);
  printPercent(loadPercent(held, done));
  Serial.print(F("       "));
  printPercent(top);
  Serial.print(F("       "));
  Serial.print(late);
  Serial.println(late ? F("   zu viel") : top > 90 ? F("   knapp") : F("   gut"));
  return !late;
}

void measureVoices() {
  Serial.println();
  Serial.println(F("MESSPROGRAMM Stimmen, Fassung 1. Bitte die Taste nicht beruehren."));
  Serial.println(F("Der Seitenton zaehlt nicht als Stimme, er laeuft immer mit."));
  silenceVoices();
  sidetone.level = 2;  // quiet, the computing time stays the same
  delay(50);
  calibrate();
  for (uint8_t hiss = 0; hiss < 2; hiss++) {
    Serial.println();
    Serial.println(hiss ? F("Mit Bandrauschen") : F("Ohne Bandrauschen"));
    Serial.println(F("             gehalten    beim Beginn  zu spaet"));
    noise.level = hiss ? 2 : 0;
    for (uint8_t count = 1; count <= MOST; count++)
      if (!probe(count)) break;
  }
  silenceVoices();
  setVolume(volume);
  clearLatency();
  Serial.println();
  Serial.println(F("Fertig. Kopiere die Tabelle. Nochmals messen: m und Enter."));
}
#endif

// ---- Main program ----

Decoder decoder;

// One line per contact or element, so that a character can be followed.
void logEvent(uint8_t note, bool on, uint32_t tick) {
  static uint32_t last = 0;
  Serial.println();
  Serial.print('+');
  Serial.print((tick - last) / TICKS_PER_MS);
  last = tick;
  switch (note) {
    case LOG_TIP: Serial.print(on ? F(" Tip zu") : F(" Tip offen")); break;
    case NOTE_RING: Serial.print(on ? F(" Ring zu") : F(" Ring offen")); break;
    case NOTE_DIT: Serial.print(on ? F("   Punkt") : F("   Pause")); break;
    case NOTE_DAH: Serial.print(on ? F("   Strich") : F("   Pause")); break;
    default: Serial.print(on ? F("   Ton") : F("   Pause")); break;
  }
}

void printDecoded(char c) {
  if (!c || !Serial.dtr()) return;
  if (logging && c != ' ') Serial.print(F("\n  => "));
  Serial.print(c);
}

void handleEvents() {
  static uint32_t onTick = 0, offTick = 0;
  static bool sounding = false;

  while (queueTail != queueHead) {
    const uint8_t note = queue[queueTail].note;
    const bool on = queue[queueTail].on;
    const uint32_t tick = queue[queueTail].tick;
    queueTail = (queueTail + 1) & (QUEUE_SIZE - 1);

    if (note != LOG_TIP) sendNote(note, on);
    if (note == NOTE_RING || note == LOG_TIP) {
      if (logging && Serial.dtr()) logEvent(note, on, tick);
      continue;
    }
    sounding = on;
    if (on) {
      printDecoded(decoder.silence(tick - offTick, keyer.ditTicks));
      onTick = tick;
      if (logging && Serial.dtr()) logEvent(note, on, tick);
    } else {
      if (logging && Serial.dtr()) logEvent(note, on, tick);
      offTick = tick;
      const bool isDah = note == NOTE_DAH ||
                         (note == NOTE_STRAIGHT && tick - onTick >= 2UL * keyer.ditTicks);
      decoder.element(isDah);
    }
  }

  if (sounding) return;
  noInterrupts();
  const uint32_t now = tickCount;
  const bool pending = queueTail != queueHead;
  interrupts();
  if (pending) return;
  printDecoded(decoder.silence(now - offTick, keyer.ditTicks));
}

void setup() {
  pinMode(PIN_TIP, INPUT_PULLUP);
  pinMode(PIN_RING, INPUT_PULLUP);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(115200);

  for (uint8_t i = 0; i <= RAMP_SAMPLES; i++)
    rampTable[i] = lround(127.5 * (1 - cos(M_PI * i / RAMP_SAMPLES)));

  setWpm(15);
  setTone(toneHz);
  setVolume(volume);

  // Ring already closed at power-on: two-pole plug, so a straight key
  delay(10);
  keyer.paddle = digitalRead(PIN_RING) == HIGH;

  attachInterrupt(digitalPinToInterrupt(PIN_TIP), onTipEdge, FALLING);
  attachInterrupt(digitalPinToInterrupt(PIN_RING), onRingEdge, FALLING);

  // Timer 4: PWM on D9 (/OC4B) at 48 kHz (24 kHz at 8 MHz) with 1000 steps. The 48 MHz clock comes from
  // the PLL that also supplies USB. There are exactly 3 periods per sample.
  noInterrupts();
  TCCR4B = 0;
  // TCCR4C first: its bits 4 to 7 mirror TCCR4A, a 0 written afterwards switches the output off.
  // Channel D for the LED on D6: lit up to the compare value, D12 stays free.
  TCCR4C = _BV(COM4D1) | _BV(PWM4D);
  TCCR4A = _BV(COM4B0) | _BV(PWM4B);
  TCCR4D = 0;
  TCCR4E = 0;
  DT4 = 0;
  PLLFRQ = (PLLFRQ & ~(_BV(PLLTM1) | _BV(PLLTM0))) |
           (PLLFRQ & _BV(PLLUSB) ? _BV(PLLTM1) | _BV(PLLTM0) : _BV(PLLTM0));
  TC4H = (PWM_STEPS - 1) >> 8;
  OCR4C = (PWM_STEPS - 1) & 0xFF;
  TC4H = (PWM_STEPS / 2) >> 8;
  OCR4B = (PWM_STEPS / 2) & 0xFF;
  TC4H = 0;
  TCNT4 = 0;
  pinMode(PIN_TONE, OUTPUT);

  // Timer 3: one interrupt per sample for sound and keyer
  TCCR3A = 0;
  TCCR3B = _BV(WGM32) | _BV(CS30);
  OCR3A = F_CPU / SAMPLE_RATE - 1;
  // The sample changes in the middle between two PWM periods, so that the
  // interrupts do not get in each other's way.
  TCCR4B = F_CPU == 16000000UL ? _BV(CS40) : _BV(CS41);
  TCNT3 = F_CPU / SAMPLE_RATE / BEATS / 2;
  TIFR4 = _BV(TOV4);
  TIMSK4 = _BV(TOIE4);
  TIFR3 = _BV(OCF3A);
  TIMSK3 = _BV(OCIE3A);
  interrupts();
}

void loop() {
  // dtr() instead of "if (Serial)": the latter waits 10 ms every time.
  static bool greeted = false;
  const bool monitorOpen = Serial.dtr();
  handleEvents();
  readMidi();
  sendBounce(117, tipBounce);
  sendBounce(118, ringBounce);
  readSerial();
  // Lights up on the Arduino Micro only, the Pro Micro has no LED on D13.
  digitalWrite(LED_BUILTIN, keyer.note ? HIGH : LOW);

  if (monitorOpen && !greeted) {
#ifdef MESSUNG
    delay(500);
    measureVoices();
#else
    printHelp();
    printStatus();
#endif
  }
  greeted = monitorOpen;
}
