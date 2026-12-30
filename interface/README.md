# Interface software

This program runs on an Arduino Pro Micro (ATmega32U4). It reads the Morse key, makes the sidetone and talks to the app by USB MIDI. How to wire the board and how to load the finished program is described in the [main README](../README.md#building-the-interface).

## Build and load with PlatformIO

Open this folder in Visual Studio Code with the PlatformIO extension, choose the environment at the bottom and click **Upload**.

| Environment | Purpose |
|---|---|
| `promicro_5V` | Default: Pro Micro with 5 V and 16 MHz |
| `promicro_3V3` | Pro Micro with 3.3 V and 8 MHz, compiled but not tested |
| `micro` | Arduino Micro, compiled but not tested |
| `messung` | Measuring program: how many voices can the board handle? Load `promicro_5V` again afterwards. |

After a change to the source code, run `./firmware-bauen.command`. It puts the new program into the app. One of the app's tests checks this.

## Serial monitor

115,200 baud. The program answers in German.

| Command | Effect |
|---|---|
| `s` / `p` | Straight key / paddle |
| `x` | Swap dit and dah |
| `a` / `b` | Iambic A / B |
| `w18` | Speed, 10 to 20 WPM |
| `t600` | Pitch, 500 to 800 Hz |
| `v5` | Volume, 0 to 10 |
| `i` / `n` | Show measurements and contact bounce / start measuring again |
| `l` | Log of contacts and elements on/off |
| `h` | Help |

## Test the logic without a board

```bash
c++ -std=c++11 pruefung/pruefung.cpp -o /tmp/pruefung && /tmp/pruefung
```

## Licenses

The program is under the [MIT License](../LICENSE). The finished `.hex` file also contains libraries under their own licenses, see [LICENSES.txt](LICENSES.txt).
