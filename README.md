# Dit2Summit

**A CW trainer for SOTA and POTA activation. Practice with your own Morse key.**

Dit2Summit sends you callsigns and whole activations in Morse code, and you answer with your own paddle or straight key. It checks both what you send and how well you time it. It runs offline, and your data stays on your computer.

**Languages:** English, German and French. The French version is a draft: no French speaker has proofread it yet. [Corrections are welcome](https://github.com/Medi64/Dit2Summit/issues).

> **This is a test version (0.6.13).** It is still being worked on, and you may find bugs. Reports are welcome under [Issues](https://github.com/Medi64/Dit2Summit/issues).
>
> **Macs with an Intel processor are not supported.** On a Mac, you need Apple silicon (M1 or later).

## Who is it for?

Dit2Summit is for radio amateurs who already know the Morse characters and want to use them on the air. It fits you if you want to:

- get ready for your first SOTA or POTA activation in CW, or practice one when you have no time to go out
- copy callsigns by ear and send them back cleanly
- practice regularly with your own key, without having to make a contact on the radio

You practice between 10 and 20 WPM. The goal is to copy and send reliably at 18 WPM, a good speed for SOTA.

**It is probably not for you** if you are still learning the characters, because the app does not teach them. A course such as [LCWO](https://lcwo.net) is a better start. If you already practice at 20 to 25 WPM, you are beyond what it offers.

## One-minute demo

https://github.com/user-attachments/assets/32486b64-3aa6-4dbc-ae79-851cb7f4313a


![Overview with learning plan and practice time](images/overview.png)

## What you can practice

- **Callsign training:** copy a callsign by ear and send it back. Each block has 20 callsigns, and a learning plan takes you step by step to your target speed, between 10 and 20 WPM.
- **SOTA/POTA activator:** play through an activation, with spot, CQ, chasers, log and evaluation. Pile-ups and summit-to-summit or park-to-park contacts are optional.
- **CW keyer:** send freely and read what arrives.
- **Band conditions:** add fading (QSB), interference (QRM) and band noise.
- **Key check:** see how much the contacts of your key bounce.

**Callsign training:** the callsign was copied, sent back correctly and with good timing.

![Callsign training with a correct answer](images/training.png)

**Activator:** you make contact on the left and enter it in the log on the right.

![Activator with radio and log](images/activator.png)

## How it fits together

![The Morse key connects to the Arduino Pro Micro, which connects to the computer by USB. Wired headphones plug into either the Arduino or the computer.](images/setup.svg)

Your key plugs into a small interface with an Arduino Pro Micro. A USB cable connects it to the computer, where the app runs. Your headphones go into the interface or into the computer.

### Where to plug in your headphones

You choose the matching “Sound output” in the app’s settings.

- **Into the interface (recommended):** the best choice for sending. The interface makes the sidetone itself, so you hear your key without noticeable delay, even on a slow computer. Callsigns come from there too. In the app: “Interface”.
- **Into the computer:** the simpler build, because you can leave out the headphone socket and its circuit. The sidetone comes slightly later, and on slower computers sometimes much later. The app shows the estimated delay. If it disturbs you when sending, use the interface. In the app: “Computer”.

**Use wired headphones.** Bluetooth is not recommended, because its delay is too long for sending.

## What you need

**You need a small interface that you build yourself.** Without it, the app cannot hear your key.

- A computer: a Mac with Apple silicon and macOS 13 or later, or a PC (amd64) with Linux. There is a package for Debian, Ubuntu and Linux Mint, and a script for [other Linux systems](#fedora-arch-and-other-linux-systems). There is also an **untested** package for 64-bit Windows. **Macs with an Intel processor are not supported.**
- An Arduino **Pro Micro (ATmega32U4) with 5 V and 16 MHz**. The similar 3.3 V model has not been tested.
- A USB data cable (a cable that only charges will not work)
- A 3.5 mm stereo socket (TRS) for the key
- For headphones on the interface: a second socket of the same kind, and the parts for one of the two headphone circuits below
- Optional: an LED and a 1 kΩ resistor, as a [status light](#status-led-optional-both-versions)
- A paddle or straight key, and wired headphones

### Tested on

- **Mac:** macOS Golden Gate 27.3.1 on a Mac mini M6. Macs with an Intel processor are **not supported**.
- **Linux:** Debian 13 on older PCs with Intel processors (version 0.6.9 on one of them, not yet tried with 0.6.13). On Ubuntu 24.04 and 26.04, Linux Mint 22.3, Fedora 45 and Arch, only a start test on computers provided by GitHub: version 0.6.13 installs, starts and shows its window. Mint, Fedora and Arch ran as containers there. Morse key, interface and sound are untested on these systems.
- **Windows:** only a start test. Version 0.6.13 starts and shows its window on Windows Server 2022 and 2025, on computers provided by GitHub. Morse key, interface and sound are untested, and nobody has tried the app on a normal Windows PC yet. If you want to be the first, there is a [package](#windows-64-bit-untested).

## Building the interface

> **Use at your own risk.** This is a private hobby project and a test version. You build the interface and use the app at your own risk. Check your wiring before you connect your computer or headphones, and start at a low volume. To the extent permitted by law, the author accepts no liability for any damage.

The key is wired the same way in both versions. Only the headphone circuit differs, so choose one. If you plug your headphones into the computer, you only need the key socket.

| | Budget version | High-end version |
|---|---|---|
| Circuit | One resistor and one capacitor | Low-pass filter and headphone amplifier with an MCP6002 op amp |
| Volume | Set in the app | Set in the app and with a trimmer |
| Tested? | **Built and tested** with the 10 µF capacitor. It works fine. | **Only simulated, not built yet.** |

If this is your first build, start with the budget version.

Unplug the USB cable while you wire the interface. Do not connect active speakers or a radio to either version. Start with a low volume before you put the headphones on.

### Key socket (both versions)

| Key socket | Pro Micro |
|---|---|
| Tip: dit, or straight key | Pin 2 |
| Ring: dah | Pin 3 |
| Sleeve | GND |

### Status LED (optional, both versions)

The LED shows whether the interface is ready. Without the app it blinks once per second, with the app it glows dimly, and it lights up brightly while you send. Everything works without it too.

| LED | Pro Micro |
|---|---|
| Long leg | Pin 6, through **a 1 kΩ resistor** |
| Short leg | GND |

### Budget version

You need a 1 kΩ resistor and a 10 µF electrolytic capacitor (16 V).

| Headphone socket | Pro Micro |
|---|---|
| Tip and ring together | Pin 9, through **the resistor and the capacitor in series** |
| Sleeve | GND |

The resistor protects the pin and limits the volume, so never leave it out. The capacitor keeps DC voltage away from the headphones. Its plus side faces the resistor, its minus side faces the headphones.

![Wiring diagram of the budget version](images/wiring.svg)

![Schematic of the budget version](images/interface-budget.png)

### High-end version

This version filters the sound and drives the headphones with an amplifier. It is designed for headphones from 16 to 600 Ω. The values come from the design and a simulation, so check the voltages before you plug in your headphones. In the simulation, the tone with 16 to 32 Ω headphones stays clean only up to about the middle of the trimmer. Turn the trimmer down before you start.

![Schematic of the high-end version](images/interface-high-end.png)

| Quantity | Part | In the schematic |
|---|---|---|
| 1 | MCP6002 op amp, DIP-8 | U1 |
| 1 | 10 Ω resistor | R9 |
| 2 | 47 Ω resistor | R12, R13 |
| 1 | 220 Ω resistor | R1 |
| 4 | 10 kΩ resistor | R2, R3, R4, R8 |
| 1 | 100 kΩ resistor | R5 |
| 1 | 10 kΩ trimmer, linear | RV1 |
| 1 | 10 nF capacitor | C2 |
| 3 | 100 nF capacitor | C1, C3, C7 |
| 1 | 10 µF electrolytic capacitor, 16 V | C4 |
| 2 | 100 µF electrolytic capacitor, 16 V | C5, C6 |

C8 (10 nF) is optional. Leave it out at first. It makes the band noise duller and quieter.

Expected voltages against GND, with no sound playing:

| Where | Voltage |
|---|---|
| Supply after R9 | 4.9 to 5.0 V |
| U1 pin 7 | 2.5 V |
| U1 pin 1 | 2.5 V |
| Tip and ring of the headphone socket | 0 V |

## Installation

Download the files from the [Releases](https://github.com/Medi64/Dit2Summit/releases) page.

### Mac (Apple silicon)

> **Macs with an Intel processor are not supported.** To check yours, open **Apple menu > About This Mac**. If it shows a chip named Apple M1 or later, the app fits. If it shows an Intel processor, the app will not start.

1. Download `Dit2Summit-0.6.13-mac-arm64.zip`, unzip it and move `Dit2Summit.app` to your Applications folder.
2. Open the app. macOS blocks it the first time. Close the message without moving the app to the Trash.
3. Open **System Settings > Privacy & Security**, scroll down to **Security** and click **Open Anyway**. Confirm with your password. The button is only there for about an hour after you tried to open the app.

**Why does macOS block it?** Apple has not checked this app. That requires a paid Apple developer membership, which this project does not have. By choosing “Open Anyway” you decide to trust this download. Apple explains the risk in [Open a Mac app from an unknown developer](https://support.apple.com/guide/mac-help/mh40616/mac). If you are not comfortable with that, do not install the app.

### Debian, Ubuntu and Linux Mint (amd64)

> Tested on Debian 13. **On Ubuntu and Linux Mint, only installing and starting is tested.** Nobody has tried the app there with a Morse key yet.

Download `dit2summit_0.6.13_amd64.deb` and install it from the folder you saved it in:

```bash
sudo apt install ./dit2summit_0.6.13_amd64.deb
```

To load the interface software onto the Pro Micro, your user needs access to the serial port. Run this once and then restart the computer:

```bash
sudo usermod -aG dialout $USER
```

### Fedora, Arch and other Linux systems

> **Only installing and starting is tested, on Fedora and Arch.** Nobody has tried the app there with a Morse key yet. Sound, delay and the interface may not work. If you try it, please tell us under [Issues](https://github.com/Medi64/Dit2Summit/issues) how it went.

You do not have to compile anything. The script downloads Electron (about 125 MB), checks it and installs the app in your home folder, with an entry in the start menu. It needs no administrator rights.

1. Install the libraries that the app needs. Most desktop systems already have them.
   - Fedora: `sudo dnf install git unzip gtk3 nss alsa-lib mesa-libgbm xdg-utils`
   - Arch: `sudo pacman -S --needed git unzip gtk3 nss alsa-lib mesa xdg-utils`
2. Download the source code of this version and run the script:

   ```bash
   git clone --depth 1 --branch v0.6.13 https://github.com/Medi64/Dit2Summit.git
   cd Dit2Summit
   bash linux/install.sh
   ```

3. Allow your user to use the serial port, so that the app can load the Pro Micro. The script shows you the right command: the group is `dialout` on Fedora and `uucp` on Arch. Then restart the computer.

To update, download the new version and run the script again. Your settings and practice data stay. To remove the app, run `bash linux/uninstall.sh`.

**Without installing:** Download `Dit2Summit-0.6.13-linux-x64.tar.gz`, unpack it and start `dit2summit` in the new folder. The same libraries are needed, and there is no entry in the start menu. Do not use this file on Ubuntu 24.04 or later. The system blocks the sandbox of the app there, so take the `.deb` package.

**Raspberry Pi and other ARM computers (64-bit):** The script also downloads the matching Electron there, but this is completely untested.

### Windows (64-bit, untested)

> **This package is untested.** It was built on a Mac. The app starts on Windows Server, but nobody has tried it on a normal Windows PC yet. Sound, delay and the interface may not work.

1. Download `Dit2Summit-0.6.13-windows-x64.zip`, right-click it and choose **Extract All**.
2. Start `Dit2Summit.exe` in the new folder. The app is not signed, so Windows may warn you with “Windows protected your PC”. If you trust this download, click **More info** and then **Run anyway**. If you are not comfortable with that, do not start the app.

On Windows, the app cannot load the interface software onto the Pro Micro yet. Load it from a Mac or a Linux PC, or [by hand](#loading-the-interface-software-by-hand).

The ZIP file contains a short checklist for testing. If you try it, please tell us under [Issues](https://github.com/Medi64/Dit2Summit/issues) what works and what does not.

### Check the download (optional)

Each release has a file with the checksums, `SHA256SUMS.txt`. Compare them with the output of `shasum -a 256 <file>` on the Mac or `sha256sum <file>` on Linux. On Windows, use `Get-FileHash <file>` in PowerShell.

## First start

1. Plug in the Pro Micro and start Dit2Summit. The setup guides you through the first steps.
2. Let the app load the interface software onto the Pro Micro (on Windows, [load it by hand](#loading-the-interface-software-by-hand)). This replaces the program that is on the board now. It takes no other tools and no internet connection.
3. Plug in your key and headphones, choose the matching sound output in the settings and send a few characters. The key symbol turns green when the interface is connected.

**Tip:** If your headphones are plugged into the interface, leave the sound output on “Interface”. Sound from the computer can lag, which was clearly noticeable on an older PC with Debian. See [Where to plug in your headphones](#where-to-plug-in-your-headphones).

The app’s help explains everything else, including what to do if the Pro Micro no longer shows up.

### Updating from an earlier version

Your settings and practice data stay. After installing the new version, load the interface software onto the Pro Micro again. The app and the interface software belong together: this version comes with interface version 4. **Settings > Version** shows which one is on your board and whether it is up to date.

## Loading the interface software by hand

**Try it from the app first.** On the Mac and on Linux, Dit2Summit loads the interface software for you: open **Help > Connecting your Morse key** and click **Load Pro Micro FW** (FW stands for firmware). The same button is under **Settings > Version**. Use one of the ways below only if that does not work.

**On Windows,** loading from the app does not work yet, so start here. These steps have not been tested on Windows.

Both ways are for the Pro Micro with **5 V and 16 MHz** and replace the program that is on the board now. The software is the same as in the app.

### With the Arduino IDE (easier)

1. Download this repository with **Code > Download ZIP** at the top of the page and unzip it.
2. Install the [Arduino IDE](https://www.arduino.cc/en/software). In its preferences, add this address to the additional boards manager URLs:
   `https://raw.githubusercontent.com/sparkfun/Arduino_Boards/main/IDE_Board_Manager/package_sparkfun_index.json`
3. Install **SparkFun AVR Boards** in the boards manager and **MIDIUSB** in the library manager.
4. Open `interface/cw-interface-test/cw-interface-test.ino`. Keep the other files in that folder, the program needs them.
5. Plug in the Pro Micro. Choose the board **SparkFun Pro Micro**, the processor **ATmega32U4 (5V, 16 MHz)** and the port.
6. Click **Upload**.

The wrong processor setting can make the board disappear from USB. If that happens, connect RST to GND twice in quick succession. The board then accepts a new program for about 8 seconds.

### With the finished file and avrdude (advanced)

Use [`interface-5V-16MHz.hex`](interface/interface-5V-16MHz.hex) if you already work with [avrdude](https://github.com/avrdudes/avrdude). The Pro Micro uses a `.hex` file, not a `.bin` file.

1. Plug in the Pro Micro and connect RST to GND twice in quick succession. The bootloader now runs for about 8 seconds, often on a different port than before.
2. Run this command within that time, with the port of the bootloader (for example `COM5`, `/dev/ttyACM0` or `/dev/cu.usbmodem101`):

```
avrdude -p atmega32u4 -c avr109 -P PORT -b 57600 -D -U flash:w:interface-5V-16MHz.hex:i
```

## Building from source

You do not need this to use the app. The ready-made packages are on the [Releases](https://github.com/Medi64/Dit2Summit/releases) page.

The app is plain JavaScript in an Electron shell, without npm packages and without a compile step. The build scripts for the packages run on a Mac, the one for Linux also on Linux.

- **Install it on Linux:** see [Fedora, Arch and other Linux systems](#fedora-arch-and-other-linux-systems).
- **Try it without building:** `app/Dit2Summit starten.command` opens the app in Google Chrome.
- **Run the tests:** `app/test.command` needs Node.js 22 or later, or Visual Studio Code. The tests of the user interface also need Google Chrome.
- **Build the packages:** see [`app/README.md`](app/README.md).
- **Change the interface software:** see [`interface/README.md`](interface/README.md).

Comments in the code of the app and the [technical documentation](docs/DOKUMENTATION.md) are in German.

## Good to know

- Callsigns are generated at random unless you import your own ADIF log. A generated callsign may belong to a real station. First names and the other stations’ references are made up.
- Spots in the activator are only an animation. Nothing is sent to SOTA, POTA or any cluster.
- There is no function yet to back up or transfer your practice data.

### Your data, and removing the app

Your settings and results are stored in a folder that still has the app’s earlier name:

- Mac: `~/Library/Application Support/CW-Trainer`
- Linux: `~/.config/CW-Trainer`
- Windows: `%APPDATA%\CW-Trainer`

To remove the app, move it to the Trash on the Mac, run `sudo apt remove dit2summit` on Debian, Ubuntu and Linux Mint, run `bash linux/uninstall.sh` if you used the script, or delete the extracted folder on Windows. The data folder stays until you delete it yourself.

## Feedback

Did something not work, or do you have an idea? Please [open an issue](https://github.com/Medi64/Dit2Summit/issues/new). You need a free GitHub account for that. Reports from Windows are especially welcome, because nobody has tried the app on a normal Windows PC yet.

For a problem, please describe what you did and what happened. In the app, open **Settings > Version**, click **Copy details** and paste the text into your report. It contains the app version, your operating system, your settings and recent errors. Your name, your callsign and your practice data are not included. If the app does not start, tell us your operating system and the version you downloaded.

Issues are public, so leave out anything private. This is a private hobby project: feedback is welcome, and help is given voluntarily, as time allows.

## License

Dit2Summit is released under the [MIT License](LICENSE), without any warranty. Fonts, elevation data and libraries have their own licenses, see [THIRD-PARTY.md](THIRD-PARTY.md). This repository holds the complete source code: the [app](app), the [interface software](interface) and the [schematics](hardware) for KiCad.

Dit2Summit is an independent project and is not affiliated with SOTA or POTA.

73, René HB9HGW
