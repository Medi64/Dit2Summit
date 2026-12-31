# Dit2Summit: the app

The app is made of the files in this folder. There are no npm packages and no compile step.

| Folder or file | Content |
|---|---|
| `js/` | Program code. Rules such as `session.js`, `decoder.js` and `activator.js` know nothing about the screen or the sound output. |
| `electron/` | Window, menu, permissions and access to the serial port |
| `fonts/` | Fonts with their license texts |
| `firmware/` | Finished interface software that the app loads onto the Pro Micro, with license texts |
| `test/` | Automatic tests and a simulated interface |

All commands below start in this folder.

## Try it without building

`./Dit2Summit\ starten.command` opens the app in Google Chrome on a Mac. Chrome and the built app store their data separately.

Without a Pro Micro, use the simulated interface: run `python3 server.py 8438` and open `http://localhost:8438/test/simulation.html`.

## Test

`./test.command` runs all tests with Node.js 22 or later, or with Visual Studio Code if Node.js is missing. The tests of the user interface run in an invisible Google Chrome with an empty data folder.

## Build

The build scripts run on a Mac. `linux-paket-bauen.py` also runs on Linux and needs `rsvg-convert` there (package `librsvg2-bin` on Debian and Ubuntu). First download Electron 45.8.2 for your system and `SHASUMS256.txt` from the [Electron releases](https://github.com/electron/electron/releases/tag/v45.8.2) into a new folder named `.electron`.

| Package | Electron file | Command |
|---|---|---|
| Mac (Apple silicon) | `electron-v45.8.2-darwin-arm64.zip` | `./mac-app-bauen.command` |
| Debian, Ubuntu, Linux Mint (amd64) and `.tar.gz` | `electron-v45.8.2-linux-x64.zip` | `python3 linux-paket-bauen.py x64` |
| Windows (64-bit, untested) | `electron-v45.8.2-win32-x64.zip` | `python3 windows-paket-bauen.py` |

The result is in `dist/`. More details are in the [technical documentation](../docs/DOKUMENTATION.md) (in German).
