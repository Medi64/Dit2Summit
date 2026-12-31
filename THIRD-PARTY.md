# Third-party components

The MIT License of Dit2Summit covers its own code only. The components below keep their own licenses. In this repository, the license texts are in [`app/fonts`](app/fonts) and [`app/firmware`](app/firmware). Electron is not part of the repository, it is only in the packages. There, the license texts are included in the app: on the Mac under `Dit2Summit.app/Contents/Resources/`, on Linux under `/opt/Dit2Summit/` (package) or `~/.local/share/Dit2Summit/` (script), on Windows in the extracted folder.

| Component | License | Copyright | Text in the app |
|---|---|---|---|
| Electron 45.8.2 | MIT | Electron contributors, GitHub Inc. | `LICENSE` |
| Chromium and other parts of Electron, including FFmpeg | various | listed for each part | `LICENSES.chromium.html` |
| Barlow, Barlow Condensed | SIL OFL 1.1 | The Barlow Project Authors | `app/fonts/` |
| B612 Mono, modified: the zero has an additional diagonal | SIL OFL 1.1 | The B612 Project Authors | `app/fonts/` |
| Rubik | SIL OFL 1.1 | The Rubik Project Authors | `app/fonts/` |
| JetBrains Mono | SIL OFL 1.1 | The JetBrains Mono Project Authors | `app/fonts/` |
| Arduino core for AVR 5.4.0 (interface software) | LGPL 2.1 or later | Arduino and others | `app/firmware/` |
| MIDIUSB 1.0.5 (interface software) | LGPL 2.1 or later, `MIDIUSB.cpp` under its own permissive license | Arduino LLC, Gary Grewal | `app/firmware/` |
| avr-libc (interface software) | BSD-style | listed in the text | `app/firmware/` |

On Debian, the `app` folder is inside `/opt/Dit2Summit/resources/`, on Windows inside `resources\`.

The complete source code of the interface software comes with the app in the folder `app/interface/` and is also in this repository under [`interface`](interface), with the finished `.hex` file and its [license texts](interface/LICENSES.txt). You can rebuild it with modified versions of the libraries.

The schematics in [`hardware`](hardware) contain symbols from the [KiCad libraries](https://www.kicad.org/libraries/license/) (CC BY-SA 4.0 with an exception for designs that use them).

## Elevation data

The map, the mountain on the start screen and the app icon were calculated from the Copernicus GLO-30 elevation model. In the source code, these are `app/js/karte.js`, `app/js/logo.js` and `app/icon.svg`. The map also appears in the screenshots in this repository.

Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

If you pass on the app, its source code or these images, keep both notices. Full terms: [Licence for the use of the Copernicus WorldDEM-30](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf).
