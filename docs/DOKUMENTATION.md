# Dit2Summit: Softwaredokumentation

Stand: 31. Dezember 2026, App 0.6.13, Schnittstelle des Interface Fassung 4

Dieses Dokument beschreibt, wie Dit2Summit aufgebaut ist und wie man es baut, prüft und weiterentwickelt. Massgebend ist der Code. Die Bedienung erklärt die Hilfe in der App.

## Inhalt

1. [Überblick](#1-überblick)
2. [Schnellstart für die Entwicklung](#2-schnellstart-für-die-entwicklung)
3. [Ordner und Dateien](#3-ordner-und-dateien)
4. [Architektur der App](#4-architektur-der-app)
5. [Rufzeichen-Training](#5-rufzeichen-training)
6. [SOTA/POTA-Activator](#6-sotapota-activator)
7. [CW-Keyer](#7-cw-keyer)
8. [Tonausgabe](#8-tonausgabe)
9. [Gespeicherte Daten](#9-gespeicherte-daten)
10. [Schnittstelle zwischen App und Interface](#10-schnittstelle-zwischen-app-und-interface)
11. [Programm auf dem Interface](#11-programm-auf-dem-interface)
12. [Bauen und Verteilen](#12-bauen-und-verteilen)
13. [Tests](#13-tests)
14. [Erweitern: häufige Aufgaben](#14-erweitern-häufige-aufgaben)
15. [Fehlersuche](#15-fehlersuche)
16. [Offene Punkte und bekannte Grenzen](#16-offene-punkte-und-bekannte-grenzen)
17. [Lizenzen](#17-lizenzen)

## 1. Überblick

Dit2Summit ist ein CW-Trainer für SOTA und POTA. Er besteht aus zwei Teilen:

| Teil | Technik | Aufgabe |
|---|---|---|
| App | Electron 45.8.2, JavaScript-Module, HTML, CSS | Bedienung, Übungsablauf, Zeichenerkennung, Auswertung, Speicherung |
| Interface | Arduino Pro Micro (ATmega32U4, 5 V/16 MHz), C++ | Liest die Morsetaste, erzeugt Punkte und Striche, Seitenton, Rufzeichen und Störungen |

![Signalwege zwischen Morsetaste, Interface, App und Kopfhörer](bilder/signalwege.svg)

- **Taste:** Der Keyer im Interface liest die Morsetaste, erzeugt den Seitenton und meldet die Tasten über USB-MIDI an die App.
- **Töne:** Die App schickt nur Befehle. Rufzeichen und Störungen erzeugt das Interface selbst.
- **Kopfhörer:** Er hängt am Interface und gibt Seitenton, Gegenstation und Störungen gemischt aus.

Drei Grundsätze prägen den Aufbau:

- **Der Seitenton entsteht im Interface, nicht im Rechner,** ausser bei der Tonausgabe «Rechner» (Kapitel 8). So hört man die eigene Taste ohne spürbare Verzögerung. Der Zielwert ist höchstens 5 ms vom Kontakt bis zum Ton.
- **Alles läuft offline.** Die App lädt nichts aus dem Internet, und die Daten bleiben auf dem Rechner.
- **Keine Fremdbibliotheken in der App.** Es gibt keine npm-Abhängigkeiten und keinen Übersetzungsschritt. Die Dateien in `app/js/` laufen so, wie sie dort stehen. Das Programm auf dem Interface verwendet nur die Bibliothek MIDIUSB.

## 2. Schnellstart für die Entwicklung

Alle Befehle gehen vom Hauptordner des Repositorys aus.

**App ohne Bauen starten.** Öffnet die Dateien in einem eigenen Fenster von Google Chrome, auf Port 8437:

```bash
"app/Dit2Summit starten.command"
```

Nach einer Änderung am Code genügt es, die Seite neu zu laden. Chrome und die gebaute App speichern ihre Daten getrennt.

**App mit nachgebildetem Interface starten.** Braucht weder Pro Micro noch Morsetaste. Danach im Browser `http://localhost:8438/test/simulation.html` öffnen:

```bash
(cd app && python3 server.py 8438)
```

Mehr dazu unter [Simulation](#simulation).

**Tests:**

```bash
app/test.command
```

**App für den Mac bauen:**

```bash
app/mac-app-bauen.command
```

Voraussetzungen:

| Wofür | Nötig |
|---|---|
| App in Chrome | macOS mit Google Chrome und `python3` |
| Tests | Node.js ab Version 22 oder Visual Studio Code unter `/Applications`, für die Tests der Testcheckliste dazu Google Chrome |
| Mac-App | Mac, `app/.electron/electron-v45.8.2-darwin-arm64.zip` und `SHASUMS256.txt` |
| Linux-Paket | Mac oder Linux (dort mit `rsvg-convert`), `python3`, das passende Electron für Linux in `app/.electron/` |
| Interface | Visual Studio Code mit PlatformIO oder Arduino IDE |

## 3. Ordner und Dateien

```
Dit2Summit/
├── README.md                Beschreibung auf Englisch
├── LICENSE                  Lizenz von Dit2Summit (MIT)
├── THIRD-PARTY.md           Lizenzen der fremden Teile
├── app/                     die App
│   ├── index.html           Grundgerüst mit Inhaltsrichtlinie (CSP)
│   ├── style.css            gesamte Gestaltung, zwei Stile, je hell und dunkel
│   ├── electron/            Fenster, Menü und Rechte (`main.js`), Meldung der Sprache (`bruecke.cjs`)
│   ├── js/                  Programmcode, siehe unten
│   ├── fonts/               Schriften mit Lizenztexten
│   ├── firmware/            fertig übersetzte Interface-Software mit Lizenztexten
│   ├── test/                automatische Tests und Simulation
│   ├── .electron/           heruntergeladenes Electron (nicht in Git)
│   └── dist/                gebaute Pakete (nicht in Git)
├── interface/               Programm für das Interface
│   ├── cw-interface-test/   Quellcode
│   ├── pruefung/            Prüfung der Logik ohne Board
│   └── platformio.ini       Boards und Bauvarianten
├── hardware/                Schaltpläne für KiCad
├── linux/                   Installation ohne `.deb`, etwa für Fedora und Arch
├── images/                  Bilder für das README
└── docs/                    dieses Dokument und die Testcheckliste
```

### Module in `app/js/`

| Datei | Aufgabe |
|---|---|
| **Regeln, ohne Bildschirm und Ton** | |
| `morse.js` | Morsetabelle, Zeitplan eines Texts |
| `anschluss.js` | Hinweis bei fehlendem Interface: Bild des Pro Micro, Symbol und Link zur Interface-Software |
| `flashen.js` | Ablauf zum Laden der Interface-Software: Board erkennen, Bootloader starten, schreiben, prüfen (AVR109) |
| `flashfenster.js` | Fenster dazu |
| `info.js` | Info-Knopf neben dem Seitentitel, sammelt die Erklärungen aller Einstellungen der Seite |
| `falten.js` | Auffalten des Bergs im Startlogo unter Linux |
| `decoder.js` | Macht aus Tastenmeldungen Zeichen und prüft das Timing |
| `callsigns.js` | Erzeugt Rufzeichen, stellt Blöcke zusammen, liest ADIF |
| `session.js` | Ablauf eines Blocks im Rufzeichen-Training |
| `scoring.js` | Punkte und Tempo-Empfehlung |
| `plan.js` | Stand im Lernplan, Übungszeit, Lernziele |
| `keyer.js` | Freies Geben |
| `activator.js` | Regeln des Activators: Verstehen, Chaser, Pile-up, S2S/P2P, Auswertung |
| `referenzen.js` | Erfundene, zum Rufzeichen passende Referenzen |
| `vornamen.js` | Erfundene, zum Land passende Vornamen |
| **Geräte und Daten** | |
| `midi.js` | Verbindung zum Interface über Web MIDI |
| `audio.js` | Mischt alle Stimmen (`arrange`), Ausgabe über den Rechner, Seitenton aus dem Rechner |
| `boardplayer.js` | Ausgabe über das Interface |
| `prellen.js` | «Tasten-Check»: zeichnet das Prellen der Kontakte auf und stellt es dar |
| `store.js` | Lädt und speichert alle Daten |
| **Bildschirme** | |
| `app.js` | Einstieg: verbindet alles, Seitenwechsel, Bedienung |
| `aktivierung.js` | Bildschirme des Activators |
| `seiten.js` | Übersicht, erster Start, Hilfe |
| `intro.js` | Intro in sechs Stationen |
| `texte.js` | Gewählte Sprache: `T` und `setLanguage()` |
| `texte-de.js`, `texte-en.js`, `texte-fr.js` | Alle sichtbaren Texte auf Deutsch, Englisch und Französisch |
| `hilfetexte-de.js`, `hilfetexte-en.js`, `hilfetexte-fr.js`, `hilfebausteine.js` | Texte der Hilfe je Sprache, gemeinsame Bausteine |
| `karte.js`, `logo.js`, `symbole.js` | Karte, Startlogo, Symbole als SVG |
| `support.js` | Reiter «Version»: Angaben für den Support, Text zum Kopieren, letzte Fehler |
| `szenen.js` | Szenen mit den Berggeissen im Startbild und nach dem Training |
| `klaenge.js` | Töne der kurzen Szenen: Hörner, Fanfare, Meckern, Kauen, Morsezeichen |
| `jodler.js` | Melodie und Singstimme der Berggeiss im Startbild |
| `riff.js`, `riffarbeiter.js` | Hard-Rock-Riff nach dem Jodler, Berechnung im Hintergrund |

## 4. Architektur der App

### Trennung von Regeln und Bildschirm

`Session` (Training) und `Activation` (Activator) kennen weder Bildschirm noch Tonausgabe. Sie bekommen beim Erstellen alles, was sie brauchen:

| Übergabe | Bedeutung |
|---|---|
| `play(text, …, done)` | Gibt etwas aus und ruft `done` am Ende auf. Bei `Session` sind es nur `play(call, done)`. |
| `stop()` | Bricht die Ausgabe ab |
| `clock` | `now()`, `after(ms, fn)` und `cancel(id)` |
| `onChange`, `onEnd`, `onQrt` | Meldungen an den Bildschirm |

Die Tests ersetzen `play` und `clock` und können so einen Ablauf ohne Ton und ohne Warten durchspielen.

### Weg eines Tastendrucks

1. Das Interface meldet Note On oder Note Off über USB-MIDI, mit Zeitstempel.
2. `midi.js` prüft die Meldung und ruft `onKey(note, on, t)` auf.
3. `app.js` gibt sie an das laufende Training, den CW-Keyer und den Activator weiter.
4. `decoder.js` sammelt Punkte und Striche.
5. Alle 10 ms ruft `app.js` überall `poll()` auf. Daran erkennt der Decoder, dass ein Zeichen oder eine Antwort zu Ende ist. Im Rufzeichen-Training endet die Antwort nach einem Wortabstand (7 Punktlängen). Stimmt das Rufzeichen bis dahin, ist aber noch nicht fertig, wartet die App drei Wortabstände (`PATIENCE` in `session.js`). Eine solche Pause zählt als zu weiter Abstand. Er wartet dabei 50 ms länger (`LATE` in `decoder.js`), falls eine Tastenmeldung verspätet ankommt. Sonst zerfiele das Zeichen, zum Beispiel C in NN.
6. Das Modul meldet mit `onChange`, dass der Bildschirm neu zu zeichnen ist.

### Seiten

`render()` in `app.js` setzt das HTML der aktuellen Seite in `#app` ein. Jede Seite ist eine Funktion im Objekt `views`, `go(name)` wechselt die Seite. Klicks laufen über einen einzigen Empfänger und werden anhand von Attributen zugeordnet:

| Attribut | Wirkung |
|---|---|
| `data-zu="hilfe"` | Seite wechseln |
| `data-tu="pause"` | Funktion im Objekt `actions` aufrufen |
| `data-setze="key" data-wert="paddle"` | Einstellung setzen |
| `data-regler="wpm"` | Schieberegler einer Einstellung |
| `data-gruppe="taste"` | Gruppe der Einstellungen: `profil`, `taste`, `ton`, `training` oder `darstellung`, auch zusammen mit `data-zu` |
| `data-ziel="prellen"` | Zusammen mit `data-zu`: rollt auf der neuen Seite zum Element mit `data-prellen` |
| `data-akt`, `data-aktfeld` | Einstellungen und Felder des Activators |

Text, den der Benutzer eingibt oder der aus einer Datei kommt, muss vor dem Einsetzen durch `esc()` aus `seiten.js`.

Die Seite `block` bereitet das Rufzeichen-Training vor und ist aufgebaut wie die Vorbereitung des Activators. «Auf dem Band» und «Ablauf» schreiben dort dieselben Werte in `settings` wie die Einstellungen. Der Block entsteht erst mit «Los geht’s!» (`startBlock()`).

`trail` merkt sich die besuchten Seiten für «Zurück». Ein laufender Block, eine Aktivierung, Auswertungen und der Lernplan kommen nicht hinein. Gemerkt werden auch Scrollstelle, Station im Intro, Thema der Hilfe und Gruppe der Einstellungen, «Zurück» führt also wieder genau dorthin. `closeSettings()` schliesst die Einstellungen beim zweiten Klick auf dasselbe Symbol und mit Esc, ein offener Info-Text geht zuerst zu.

`escape()` sorgt dafür, dass Esc überall dasselbe macht wie der Knopf oben links. Ausserhalb der Seiten mit Menü ist das ein Kreuz mit «Esc» (`closeButton()` in `symbole.js`). Im Block und im Activator öffnet es die Rückfrage zum Beenden, ein Block ohne beantwortetes Rufzeichen endet sofort. In den Einstellungen bricht es zuerst eine laufende Probe ab. Von den Auswertungen führt `leaveEvaluation()` zu «Training».

Beim ersten Start folgt auf das Einrichten von Profil und Lernplan einmal das Intro, danach die Übersicht. Später stehen Profil und Lernplan in den Einstellungen, Änderungen gelten dort sofort (`finishSetup()` und `saveProfile()` in `app.js`).

### Gestaltung

Es gibt zwei Stile. `applyTheme()` setzt am `html`-Element `data-stil` (`topo` oder `abendrot`) und `data-theme` (`hell` oder `dunkel`). «Topo» ist die Grundlage in `style.css`, «Abendrot» steht am Schluss der Datei unter `[data-stil=abendrot]` und ändert nur Farben, Schriften und Formen. Neue Farben darum immer über die Variablen in `:root` setzen, nie fest im Markup.

Jeder Weg auf einer Karte besteht wie im Startbild aus dreimal «CW» in Morsezeichen. `morseweg()` in `karte.js` zeichnet ihn für Übersicht, Intro, Spotten, Auswertung der Aktivierung und die Seitenleiste beim ersten Start. Das Startbild verwendet dieselbe Zeichenfolge (`ZEICHEN`), dort erscheinen die Zeichen einzeln. Im Intro deckt eine Maske den schon begangenen Teil kräftig auf.

Die Radiowellen im Startbild laufen ohne Ende nach aussen: Jeder Ring wächst bis zur Grösse und Deckkraft des nächsten und beginnt dann von vorne (`RINGE` in `logo.js`, `funkwelle` in `style.css`). Solange das Startbild die Klasse `riff` trägt, werden sie auf jeden Schlag kurz dicker. Bei «Bewegung reduzieren» stehen sie still.

### Szenen mit den Berggeissen

Auf dem Berg stehen zwei Berggeissen, eine braune und eine kleinere helle. `playScene()` in `szenen.js` legt eine Szene über die App. Ein Klick oder eine beliebige Taste, auch die Morsetaste, überspringt sie und beendet den Ton. Jede Szene in `SCENES` hat einen Ton (`sound`), einen Ablauf (`play`) und bei Bedarf Requisiten (`hinten`, `vorn`) und Text.

| Szene | Wann | Was geschieht | Dauer |
|---|---|---|---|
| `jodler` | Start | Sie jodeln und hüpfen zum Riff um den Gipfel | 26,5 s |
| `taste` | Start | Die braune gibt mit dem Huf «CQ CQ», die helle antwortet vom Nachbargipfel «MEH» | 13 s |
| `salat` | Start | «Antennensalat»: Die helle rüttelt mit dem Huf am Abspannseil, der Mast wackelt, die braune zieht sie am Schwanz weg | 13 s |
| `gruss` | Training geschafft | «Gipfelgruss»: Sie stossen die Hörner zusammen, die Funken morsen «73» | 4,5 s |
| `fahne` | Rekord | «Gipfelfahne»: Die helle hisst eine Fahne mit den Punkten, die braune salutiert | 5 s |
| `znueni` | Lange geübt | «Znüni»: Die braune klaut der hellen den Käse | 5 s |

Beim Start kommen die drei Szenen aus `OPENING` der Reihe nach, gezählt wird in `starts`. Nach einem Block oder einer Aktivierung entscheidet `celebration()` in `plan.js`, höchstens eine Szene kommt, in dieser Reihenfolge:

1. `fahne`: mehr Punkte als alle früheren vollständigen Blöcke, bei Aktivierungen als alle früheren erfolgreichen. Es braucht mindestens drei davon (`RECORD_AFTER`).
2. `znueni`: Die Übungszeit von heute erreicht damit 30 Minuten (`BREAK_AFTER`), also höchstens einmal am Tag.
3. `gruss`: vollständiger Block mit mindestens 90 % auf Anhieb oder erfolgreiche Aktivierung.

Die Einstellung `goats` schaltet nur die Szenen nach dem Training aus. `spot()` stellt eine Geiss an eine Stelle auf dem Boden, `walk()` führt sie dem Boden entlang. Haltungen sind Klassen in `style.css`. Bild und Ton laufen ab dem Beginn des Tons gemeinsam (`until()`). Kommt kein Ton zustande, läuft die Szene still weiter.

`app/test/bedienung/aufnahme.js` nimmt eine Szene als Bilder oder als Video mit Ton auf, der Aufruf steht am Anfang der Datei.

#### Ablauf des Jodlers

Klassen an der einzelnen Geiss (`.da`) steuern ihre Haltung. Die Zeiten gelten für die braune. Die helle steht 0,26 s später auf (`LATE`) und ist beim Riff anderthalb Schläge hinterher, so hüpfen die zwei abwechselnd und bleiben im Takt:

| Zeit | Klasse | Was geschieht |
|---|---|---|
| 3,6 s | `steht` | Der rote Weg ist oben (`ARRIVED`), sie stellt sich auf die Hinterbeine |
| ab 4 s | `jodelt` | Sie jodelt |
| 7,8 s | `nickt` | Auftakt des Schlagzeugs (`PICKUP`), sie bleibt auf den Hinterbeinen und nickt im Takt |
| 8,6 s | `groovt` | Das Riff beginnt (`RIFF`). Sie hüpft auf den Hinterbeinen zweimal um den Gipfel, eine Runde dauert 16 Schläge. Hinter dem Gipfel verdeckt sie der Ausschnitt `davor` in `logo.js` |
| 21,9 s | `schaut` | Schlussakkord (`FINALE`). Sie steht auf allen vieren und geniesst 2,2 s die Aussicht, während der Akkord ausklingt |
| 24,1 s | `pupst` | Pointe: Sie furzt (`PUFF`, Ton aus `puff()`), hinter ihr steigt ein Wölkchen auf. |
| 24,6 s | `staunt` | Die helle dreht sich um und macht grosse Augen. Nach 2 s (`VIEW`) verschwindet das Startbild |

Sie singt «Ho-la-di-ri-di-o-ho-la-ri-o!», je Silbe ein Ton (`SONG` in `jodler.js`). `yodel()` berechnet dafür eine Singstimme: Stimmlippen mit Hauch, fünf Resonanzen je Laut, gleitende Tonhöhe, Vibrato auf langen Tönen, Umschlag zwischen Brust- und Kopfstimme und Hall. `SINGER` legt Stimmlage, Klangfarbe, Hall und Echo fest.

Nach dem Jodler folgt ein eigenes Hard-Rock-Riff mit 144 Schlägen pro Minute, `riff()` in `riff.js`. Links und rechts spielt je eine Gitarre, in der Mitte stehen Bass, Schlagzeug und in der zweiten Runde eine Sologitarre. Jede Saite wird als umlaufende Schwingung berechnet (`pluck()`), danach folgen Vorstufe, Endstufe und Lautsprecherbox (`guitar()`) und ein kurzer Nachhall (`room()`). Der Bass spielt eine Oktave unter der Gitarre. Verzerrung, Tiefen und Lautstärken stehen in `BAND`. Die Noten stehen als Listen am Anfang der Datei. Das Rechnen läuft in einem Worker (`riffarbeiter.js`), während sich das Startbild aufbaut. Der Jodler ist auf einem schnellen Mac in rund 30 ms berechnet, das Riff braucht knapp eine Sekunde und auf langsamen Rechnern ein Vielfaches. Darum schickt der Worker zuerst den Jodler und danach `band()`, das Riff samt Pointe. `Player.join()` hängt es im Takt an, kommt es zu spät, steigt es mittendrin ein. `music()` fügt für die Tests alles zusammen. Die Takte in `style.css` richten sich nach `--schlag`, das die Szene aus `BEAT` setzt.

Der Ton kommt über `Player.sing()` immer aus dem Rechner, auch wenn als Ausgabe das Interface gewählt ist, denn dieses kann nur Töne. Überspringen beendet Bild und Ton sofort. Ist im Betriebssystem «Bewegung reduzieren» eingeschaltet, bleiben sie auf allen vieren, und die Szenen zeigen nur die einzelnen Stellungen.

### Sprache

`T` in `texte.js` enthält alle Texte der gewählten Sprache. `setLanguage()` tauscht `T` aus, setzt `lang` am `html`-Element und meldet die Sprache der Electron-Hülle für die Menüleiste. Danach zeichnet `render()` die Seite neu. `T` darum immer erst beim Zeichnen auslesen, nie beim Laden eines Moduls festhalten.

Gewählt wird die Sprache in den Einstellungen im Profil, beim ersten Start auch auf der ersten Seite. Gespeicherte Werte wie `ohne` oder `generiert` bleiben in jeder Sprache gleich, übersetzt wird nur die Anzeige (`T.werte`). Was in Morse gegeben wird, hängt nicht von der Sprache ab.

### Reiter «Version»

`details()` in `support.js` stellt die Angaben als Tabellen zusammen, zuoberst immer App, Interface und Rechner, `supportText()` macht daraus einen englischen Text für Meldungen auf GitHub. In der Oberfläche steht bewusst nirgends «Support», Hilfe gibt es freiwillig und nach Möglichkeit. Meldungen sind öffentlich, darum gehören Name, Rufzeichen, Übungsdaten und Pfade nie hinein. `watchErrors()` merkt sich alle Fehler, die sonst nur in der Konsole stünden. Dazu kommen fehlender Zugriff auf MIDI, misslungenes Speichern und misslungenes Laden der Interface-Software. Steigt `VERSION` in `cw-interface-test.ino`, muss `FIRMWARE` in `midi.js` mit, ein Test prüft das.

### Erster Start

Solange `profile` leer ist, zeigt die App nach dem Startbild die Einrichtung (`welcome()` in `seiten.js`) mit vier Schritten: Willkommen (Sprache, Stil, Hell oder dunkel), Check-in (Name, Rufzeichen, Lernziel), Taste und Ton (Anzeige des Interfaces, Morsetaste, Lampen, Tonausgabe, Lautstärke) und Lernplan. Danach öffnet sich das Intro. Sprache, Aussehen, Taste und Ton gelten sofort und stehen in `settings`, das Profil wird erst am Schluss gespeichert. Weiter geht es auch ohne Interface.

Zum Ausprobieren startet `--probe` die App im eigenen Ordner `CW-Trainer-Probe`, der bei jedem solchen Start geleert wird. Profil und Übungsdaten bleiben unberührt:

```bash
open -n app/dist/Dit2Summit.app --args --probe
```

### Electron-Hülle

`electron/main.js` ist bewusst klein:

- Die App läuft unter dem eigenen Protokoll `cwtrainer://app/`. Ausgeliefert werden nur `index.html`, `style.css`, `icon.svg` und die Dateien direkt in `js/` und `fonts/`. Unterordner erlaubt das Muster `PUBLIC` nicht.
- Von den Berechtigungen ist nur MIDI erlaubt. Electron meldet jede MIDI-Anfrage als `midiSysex`, darum sind beide Namen freigegeben.
- Neue Fenster und das Verlassen der Seite sind gesperrt.
- Es läuft immer nur eine Instanz. Ein zweiter Start holt das vorhandene Fenster nach vorn.
- `bruecke.cjs` gibt der Seite nur wenige Funktionen. Mit `huelle.sprache()` wechselt die Menüleiste auf dem Mac die Sprache.
- `huelle.interfaceOrdner()` kopiert die beiliegende Interface-Software nach `~/Dit2Summit-Interface-<Version>` und öffnet den Ordner. Vorhandene Dateien bleiben unverändert. Direkt in der App liesse sie sich nicht übersetzen, weil PlatformIO in den Ordner schreibt.
- `huelle.flasher` sucht Boards und lädt die beiliegende Interface-Software, auf dem Mac und unter Linux. Den Zugriff auf den Anschluss macht `seriell.js` in der Hülle, die Seite bestimmt nie, was geladen wird. Web Serial taugt dafür nicht: Boards ohne Seriennummer fehlen in der Liste, und die Auswahl verlangt auf dem Mac Zugriff auf Bluetooth. Fehlt unter Linux das Recht für den Anschluss (`EACCES`), nennt das Fenster den Befehl für die Gruppe `dialout` (Debian, Ubuntu, Fedora), den Namen `uucp` für Arch und den nötigen Neustart.
- Für den Reiter «Version»: `huelle.system()` liefert Version, Baudatum, Betriebssystem und Prozessor, ohne Rechnername, Benutzer und Pfade. `huelle.kopieren(text)` legt Text in die Zwischenablage. `huelle.problemMelden()` öffnet die Issues auf GitHub im Browser, die Adresse steht fest in `main.js`. Das Baudatum tragen die Bauprogramme als `gebaut` in die ausgelieferte `package.json` ein.
- `backgroundThrottling` ist aus, damit die Zeitsteuerung im Hintergrund weiterläuft.

Die Inhaltsrichtlinie in `index.html` erlaubt nur eigene Dateien, Skripte direkt im HTML sind gesperrt.

**Namen, die nicht geändert werden dürfen.** Die Software hiess früher CW-Trainer. Diese Namen sind geblieben, weil sonst Punkte und Einstellungen nicht mehr gefunden würden oder macOS die App nicht wiedererkennt:

- Datenordner `CW-Trainer` (`app.setPath` in `main.js`)
- Protokoll `cwtrainer`
- Schlüssel `cw-trainer` in `store.js`
- Kennung `ch.cw-trainer.app` in `mac-app-bauen.command`

## 5. Rufzeichen-Training

### Ablauf eines Blocks

Ein Block hat 20 Rufzeichen (`BLOCK_SIZE`). `Session` durchläuft diese Phasen:

```
bereit ─► hoeren ─► geben ─┬─► richtig ───────────► nächstes Rufzeichen
             ▲             ├─► falsch ──┐
             └─────────────┼────────────┘ Wiederholung
                           └─► loesung ───────────► nächstes Rufzeichen
                                                    nach dem letzten: ende
```

| Phase | Bedeutung | Dauer |
|---|---|---|
| `bereit` | Bis `start()`, in der App nur einen Augenblick | |
| `hoeren` | Das Rufzeichen läuft, der Seitenton ist stumm. Danach folgen 250 ms Ruhe. | |
| `geben` | Der Benutzer schreibt auf und gibt | bis Antwort oder Wartezeit zu Ende |
| `richtig` | Ergebnis mit Punkten | 1,7 s |
| `falsch` | Falsches Zeichen, falsches Timing oder zu lange gewartet | 3 s |
| `loesung` | Übersprungen oder keine Wiederholung mehr übrig, 0 Punkte | 3 s |

Die Anzeigezeit beginnt neu, wenn der Benutzer noch tastet oder schreibt. So kommt nie ein Rufzeichen dazwischen.

Mit Eingabefeld beginnt die Wartezeit fürs Geben erst nach Enter. Steht vorher nach der Wartezeit nichts oder etwas Falsches im Feld, kommt das Rufzeichen nochmals, und das zählt als Wiederholung. Gewertet wird nur, was mit der Morsetaste gegeben wurde.

«Pause» unterbricht jederzeit. Danach beginnt das aktuelle Rufzeichen von vorn, ohne als Wiederholung zu zählen. Wird das Interface getrennt, pausiert der Block von selbst.

### Zeichenerkennung und Timing

Massstab ist die Punktlänge: `1200 / WPM` Millisekunden, mit dem Tempo beim Geben (`keyWpm`). Beim Straight Key passt sie sich der Hand an, höchstens um den Faktor 1,6. `TOLERANCE` in `decoder.js` legt um jede Grenze 15 % Spielraum.

| Regel | Wert in Punktlängen |
|---|---|
| Zeichen zu Ende | ab 2 ohne Ton |
| Abstand zwischen Zeichen zu knapp | unter 2,04 |
| Abstand zwischen Zeichen zu weit | über 5,75 (mit zusätzlichem Abstand entsprechend mehr) |
| Antwort zu Ende | ab 7 ohne Ton (mit zusätzlichem Abstand entsprechend mehr) |
| Straight Key: Strich statt Punkt | ab 2 |
| Straight Key: Punkt | 0,43 bis 1,84 |
| Straight Key: Strich | 1,87 bis 4,83 |
| Straight Key: Pause im Zeichen | 0,38 bis 2,07 |

Beim Paddle prüft der Decoder nur die Abstände, denn Punkte und Striche macht der Keyer.

Jedes Zeichen bekommt eine Beurteilung: `gut`, `knapp`, `weit`, `element` (ungleichmässig) oder `unlesbar`. Ein richtiges Rufzeichen mit falschem Timing gilt als falsch. Ein unlesbares Zeichen erscheint als `*`. Spricht die Pause im Innern oder die Zahl der Elemente dafür, dass zwei Zeichen zusammengelaufen sind, lautet die Beurteilung `knapp`.

### Punkte

```
Punkte = (100 − 20 × Wiederholungen) × WPM / 18 + Bonus
Bonus  = 20 × (1 − Reaktionszeit / Wartezeit), mindestens 0
```

Das Ergebnis wird gerundet und ist nie negativ. Bei unbegrenzter Wartezeit gibt es keinen Bonus. QSB und QRM ändern die Punkte nicht.

### Lernplan und Empfehlung

- **Quote:** Anteil der Rufzeichen, die beim ersten Versuch richtig waren.
- **Etappe erreicht:** drei vollständige Blöcke hintereinander beim selben Tempo mit je mindestens 90 %.
- Punkte, Etappen, Empfehlung und das Tempo der Chaser richten sich nach dem Tempo beim Hören (`wpm`).
- **Hinweis zum Geben:** Ist das Zieltempo beim Hören erreicht und `keyWpm` noch unter `keyTo`, sagen es die Übersicht und die Auswertung des Blocks. Auf den Lernplan hat das keinen Einfluss.
- **Empfehlung:** nach einer solchen Serie 1 WPM mehr, ab dem Zieltempo beim Hören (`to`) stattdessen im gleichen Tempo QSB und QRM «mittel», dann «stark».
- **Lernziele** (`goalState` in `plan.js`):

| Ziel | Erreicht mit |
|---|---|
| `rufzeichen` | Zieltempo beim Hören aus dem Profil |
| `sota`, `pota` | einer erfolgreichen Aktivierung dieser Art |
| `ueben` | dem Wochenziel in vier Wochen hintereinander |

Aktivierungen zählen für Zeit und Punkte, nicht für Etappen und Empfehlung.

### Quelle der Rufzeichen

`generateCallsign()` wählt ein Präfix nach Gewicht, vor allem aus Europa, und ergänzt Ziffer und Buchstaben. Rund 5 % bekommen `/P`. Alternativ kommen die Rufzeichen aus einem importierten Logbuch im Format ADIF. Gelesen wird daraus nur das Feld `CALL`.

## 6. SOTA/POTA-Activator

Der Benutzer aktiviert, die Software spielt die Chaser. `activator.js` enthält die Regeln, `aktivierung.js` die Bildschirme: Vorbereitung, Spotten (nur eine Animation), Betrieb und Auswertung.

### Ablauf eines QSO

| `stage` | Bedeutung | Weiter mit |
|---|---|---|
| `frei` | Niemand ruft | CQ oder dem eigenen Rufzeichen |
| `gerufen` | Ein Chaser oder das Pile-up wartet | Rufzeichen und Rapport |
| `rapport` | Der Chaser hat seinen Rapport gegeben | Bestätigung, Schluss oder neuem CQ |
| `ende` | Aktivierung beendet | |

Mit QRT oder dem Kreuz oben links endet die Aktivierung.

Die Anzeige RX/TX oben rechts im Feld «Funk» folgt `band`. `tx` gilt, solange der Benutzer gibt, und bleibt nach dem letzten Zeichen 8 Punktlängen stehen (bei 20 WPM rund 0,5 s, mit Farnsworth länger), damit sie zwischen Zeichen und Wörtern nicht flackert. `rx` gilt, solange ein Chaser gibt, sonst ist die Anzeige aus (`still`). Gibt der Benutzer, während noch ein Chaser gibt, geht `tx` vor.

### Was hat der Benutzer gegeben?

`understand()` sucht die Schlüsselteile in beliebiger Reihenfolge: Rufzeichen, Rapport, Referenz, Name, Rückfrage, QRS, QRT, CQ und Schluss. Drei Regeln sind beim Ändern wichtig:

- Falsch gesetzte Abstände sind erlaubt, zum Beispiel «55 9» oder «5 N N».
- Referenzen werden zuerst entfernt, weil ihre Nummern sonst wie ein Rapport aussehen.
- Grussformeln und Füllwörter stehen in `FILLER`, `ONLY_REPORT` enthält dieselbe Wortliste zweimal. Fehlt dort ein Wort, kann es als falsches Rufzeichen gelten.

### Verhalten der Chaser

| Verhalten | Wert |
|---|---|
| Tempo | Tempo beim Hören oder bis 3 WPM langsamer |
| Tonhöhe | bis 60 Hz neben dem eingestellten Ton, im Pile-up bis 100 Hz, bei «Chaos» bis 150 Hz |
| Straight Key | Längen und Abstände bis 12 % unregelmässig |
| Antwort auf einen Durchgang | nach 0,2 bis 0,7 s |
| Antwort auf CQ | nach 1,2 bis 3,5 s |
| Keine Antwort vom Benutzer | ruft alle 10 s nochmals, nach drei Malen gibt er auf |
| QRS | 3 WPM langsamer, mindestens 5 WPM |
| Nach dem Eintrag ins Log | nach 8 s Ruhe ruft der nächste von selbst |

Die beiden Antwortzeiten beginnen erst, wenn die App den Durchgang als beendet erkannt hat. Nach K, BK oder einem Fragezeichen geht das schneller.

### Pile-up

| Einstellung | Chaser gleichzeitig wartend |
|---|---|
| `kein` | 1 |
| `2` | 2 |
| `4` | 4 |
| `chaos` | 6 bis 10, einzelne rufen zu schnell, doppelt oder dazwischen |

Höchstens drei sind gleichzeitig zu hören, die übrigen rufen versetzt. Das Pile-up verstummt beim ersten Tastendruck. Ein einzelner Chaser gibt dagegen zu Ende. Teile eines Rufzeichens wie `DL1?` sprechen nur die passenden Chaser an.

### S2S und P2P

Ist die Option eingeschaltet, aktiviert unter je fünf Chasern einer selbst. Er hat `/P` im Rufzeichen und eine erfundene Referenz. Bei «4 Chaser» und «Chaos» sagt er S2S oder P2P manchmal erst nach dem Rapport an. Er fragt höchstens zweimal nach der fehlenden Referenz und einmal nach der Bestätigung.

### Auswertung

`evaluate()` vergleicht das Log mit den QSOs, die stattgefunden haben. Mögliche Fehler je Eintrag:

| Kürzel | Bedeutung |
|---|---|
| `ruf` | Rufzeichen falsch, bis drei Zeichen daneben |
| `ges`, `emp` | Gegebener oder empfangener Rapport falsch |
| `ref`, `ohneRef` | Referenz falsch oder zu viel |
| `doppelt` | Schon geloggt |
| `keins` | Kein passendes QSO |

Jedes richtige QSO gibt Punkte nach der Formel aus Kapitel 5, ohne Bonus und mit Rückfragen statt Wiederholungen. Hat der Benutzer den angezeigten Namen des Chasers irgendwann im QSO richtig getastet (`named`), kommen `NAME_POINTS` = 10 Punkte dazu, unabhängig vom Tempo und höchstens einmal pro QSO. Ohne Namen gibt es keinen Abzug. Erfolgreich ist eine Aktivierung ab 4 richtigen QSOs (SOTA) oder 10 (POTA), das gibt 100 Punkte dazu.

## 7. CW-Keyer

`FreeKeyer` schreibt mit, was getastet wird, höchstens 600 Zeichen. Ein neues Wort beginnt ab 5 Punktlängen Pause. Es gibt keine Punkte, und nichts wird gespeichert. Der Activator verwendet dieselbe Klasse, um das Gegebene mitzulesen.

## 8. Tonausgabe

Es gibt zwei Ausgaben mit gleicher Bedienung (`play`, `stop`, `background`):

| Klasse | Ausgabe | Verwendet, wenn |
|---|---|---|
| `BoardPlayer` | Kopfhörer am Interface | Tonausgabe «Interface» gewählt ist und das Interface ab Fassung 2 verbunden ist |
| `Player` | Rechner, über Web Audio | sonst |

`arrange()` in `audio.js` erstellt für beide denselben Zeitplan und verteilt ihn auf höchstens drei Stimmen (`VOICES`).

- **QSB:** `fading()` wechselt zufällig zwischen lauten und leisen Stellen.
- **QRM:** eine Störstation bei «mittel», zwei bei «stark», 120 bis 350 Hz neben dem Rufzeichen. Im Pile-up sind sie nur zu hören, solange eine Stimme frei ist.
- **Bandrauschen:** läuft im Block und während der Aktivierung durchgehend, ausser in der Pause.
- **Übersteuerung:** `headroom()` senkt alle Stimmen gemeinsam ab, wenn ihre Summe zu gross würde.

`BoardPlayer` schickt Töne höchstens 120 ms im Voraus. Darum wirkt der Lautstärkeregler schon während der Ausgabe. Weil abgeschickte Meldungen nicht zurückzuholen sind, sendet `stop()` zweimal «Ruhe»: sofort und nach der letzten möglichen Meldung.

Die Einstellung `output` bestimmt, woher der Ton kommt:

| Wert | Rufzeichen und Störungen | Seitenton |
|---|---|---|
| `interface` | Interface | Interface |
| `komplett` | Rechner | Rechner, am Interface steckt nur die Taste |

Bis 0.6.7 gab es zusätzlich `rechner`: Rufzeichen aus dem Rechner, Seitenton aus dem Interface. `store.js` macht daraus beim Laden `interface`.

Bei `komplett` meldet die App dem Interface die Lautstärke 0 für den Seitenton (CC 7). Punkte und Striche erzeugt weiterhin das Interface, ein neues Programm braucht es dafür nicht. `Sidetone` in `audio.js` spielt zu jeder Tastenmeldung den Ton. Dafür hat die Klasse eine eigene Ausgabe mit dem kleinsten möglichen Puffer (`latencyHint: 0`). Kommt die Meldung zum Beginn eines Tons verspätet an, endet er entsprechend später, damit seine Länge stimmt. Schliesst die App, bekommt das Interface seine Lautstärke zurück.

**Verzögerung bei `komplett`,** gemessen am 30.12.2026 auf einem Mac mit M6 und den eingebauten Lautsprechern, mit einer künstlichen MIDI-Quelle und 300 Tönen: im Mittel 9,5 ms von der Meldung bis zur Ausgabe, höchstens 11 ms. Die Prüf-App war dabei stummgeschaltet. Eine Gegenprobe über die echte Tonausgabe mit einem lautlosen Ton ergab mit `latencyHint: 0` ebenfalls rund 10 ms, mit `'interactive'` rund 15 ms. Die Zeit der Tonausgabe meldet das Betriebssystem, sie ist nicht mit einem Mikrofon nachgemessen. Der Weg von der Taste durch Interface und USB kommt dazu. Die Einstellungen zeigen den Schätzwert für die gerade gewählte Tonausgabe an, über 50 ms mit dem Hinweis auf einen Kopfhörer mit Kabel.

## 9. Gespeicherte Daten

Alles liegt als ein JSON-Objekt unter dem Schlüssel `cw-trainer` im `localStorage`. `save()` schreibt jedes Mal das ganze Objekt. Gelingt das nicht, zeigt die App unten eine Meldung (`onSave()` in `store.js`) und läuft weiter. Die Meldung verschwindet, sobald das Speichern wieder gelingt.

| Umgebung | Ort |
|---|---|
| Mac-App | `~/Library/Application Support/CW-Trainer/` |
| Linux | Ordner `CW-Trainer` im Konfigurationsordner, üblicherweise `~/.config/CW-Trainer/` |
| Chrome | Profil von Chrome, getrennt nach Adresse und Port |

> **Achtung:** In diesem Ordner liegen echte Übungsdaten. Zum Untersuchen immer eine Kopie verwenden und zum Ausprobieren die Simulation.

### `settings`

| Feld | Werte | Standard |
|---|---|---|
| `language` | `de`, `en`, `fr` | Beim ersten Start die Sprache des Rechners, sonst `en`. Ein Profil ohne gespeicherte Sprache bleibt bei `de` |
| `style` | `topo`, `abendrot` | `topo` |
| `theme` | `hell`, `dunkel`, `system` | `system` |
| `goats` | `an`, `aus`: Berggeissen nach dem Training | `an` |
| `wpm` | Tempo beim Hören, 10–20 | 15 |
| `keyWpm` | Tempo beim Geben, 10–20 | 15, bei älteren Daten der Wert von `wpm` |
| `hz` | 500–800, in Schritten von 10 | 600 |
| `extraGap` | 0–10 Punktlängen (Farnsworth) | 0 |
| `output` | `interface`, `komplett`, siehe Kapitel 8 | `interface` |
| `sidetone` | 0–10 | 5 |
| `callVolume` | 1–10 | 5 |
| `coupled` | `true`, `false`: Seitenton und Rufzeichen gekoppelt. Beim Koppeln gilt der kleinere Wert für beide, mindestens 1, danach ändern sie sich gemeinsam. Beim Trennen bleibt der letzte Wert | `false` |
| `key` | `paddle`, `straight` | `paddle` |
| `iambic` | `A`, `B` | `B` |
| `swap` | `true`, `false` | `false` |
| `source` | `generiert`, `logbuch` | `generiert` |
| `qsb`, `qrm` | `ohne`, `mittel`, `stark` | `ohne` |
| `qrn` | `ohne`, `leicht` | `ohne` |
| `repetitions` | 1–8, 9 heisst unbegrenzt | 4 |
| `wait` | 1–5 Sekunden, 6 heisst unbegrenzt | 2 |
| `notes` | `feld`, `ohne` | `feld` |
| `callKey` | Taste der Gegenstation im Rufzeichen-Training: `straight` (ungleichmässig, `SWING` in `activator.js`), `paddle`, `gemischt` (wechselt je Rufzeichen) | `paddle` |

### `profile`

`null` bis zum Abschluss des ersten Starts, danach:

| Feld | Bedeutung |
|---|---|
| `name`, `call` | Name und Rufzeichen |
| `goal` | `rufzeichen`, `sota`, `pota` oder `ueben` |
| `from`, `to` | Start- und Zieltempo beim Hören in WPM, 10–20 |
| `keyTo` | Zieltempo beim Geben in WPM, 10–20, bei älteren Daten der Wert von `to` |
| `minutes` | Übungszeit pro Woche, 30–300 |

### `activator`

| Feld | Bedeutung | Standard |
|---|---|---|
| `ref` | Letzte Referenz | leer |
| `portable`, `abroad`, `prefix` | `/P` und Präfix im Ausland | `true`, `false`, `DL/` |
| `qsb`, `qrm`, `qrn` | Störungen und Bandrauschen, unabhängig vom Training. Fehlt `qrn` in älteren Daten, gilt der Wert aus `settings` | `ohne` |
| `chaserKey` | `straight`, `paddle`, `gemischt` | `gemischt` |
| `names` | Vornamen anzeigen | `true` |
| `pileup` | `kein`, `2`, `4`, `chaos` | `kein` |
| `s2s` | S2S und P2P | `false` |

Tempo, Tonhöhe und zusätzlichen Abstand übernimmt der Activator aus `settings`.

### `sessions`

Ein Eintrag pro Block oder Aktivierung. Zeiten sind in Millisekunden, `date` ist im ISO-Format in UTC.

| Feld | Block | Aktivierung |
|---|---|---|
| `date`, `wpm`, `qsb`, `qrm`, `qrn`, `points`, `duration`, `complete` | ja | ja |
| `type` | fehlt | `activator` |
| `rate` | Quote von 0 bis 1 | fehlt |
| `results` | Je Rufzeichen `call`, `state`, `points`, `repetitions`, `tries` | fehlt |
| `open` | Angefangenes Rufzeichen bei Abbruch | fehlt |
| `ref`, `program`, `pileup` | fehlt | Referenz, `SOTA` oder `POTA`, Pile-up |
| `success`, `right`, `logged` | fehlt | Erfolg, richtige und geloggte QSOs |
| `s2s` | fehlt | Zahl der richtigen S2S oder P2P, `null` ohne diese Einstellung, fehlt bei älteren Einträgen |

`state` ist `gut`, `wdh` (mit Wiederholung), `fehler` oder `uebersprungen`. `tries` hält jeden Fehlversuch fest: Grund, was gegeben und aufgeschrieben wurde, das Timing und seit 0.3.2 unter `gaps` den Abstand vor jedem Zeichen in Punktlängen.

**Grenze.** `results` und `open` bleiben nur für die letzten 200 Blöcke (`DETAILED` in `store.js`). `trim()` entfernt sie bei älteren Blöcken vor jedem Speichern. Alles andere bleibt für immer, weil Lernplan, Lernziel und Verlauf es brauchen. Heute zeigt die App diese Einzelheiten nach dem Block nicht mehr an. Von Aktivierungen speichert sie nur die Zusammenfassung, das Log selbst nicht.

**Platz.** In der Mac-App fasst der `localStorage` 100 MiB, gemessen am 29. Dezember 2026 mit Electron 45.8.2 in einem eigenen Datenordner. Das sind rund 52 Millionen Zeichen. Browser erlauben üblicherweise nur [bis 5 MiB](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Ein Block braucht mit Einzelheiten rund 1,6 KB ohne Fehlversuche und rund 10 KB mit vier Fehlversuchen je Rufzeichen.

### Weitere Felder

- `logbook`: Rufzeichen aus dem importierten ADIF-Logbuch
- `starts`: Anzahl Starts, bestimmt die Szene im Startbild
- `errors`: die letzten 5 Fehler für den Support, `{ date, text, times }`. Name, Rufzeichen und Pfade mit Benutzernamen werden vor dem Speichern ersetzt.
- `bounces`: Prellen in ms, die letzten 100 Tastendrücke je Kontakt (`tip`, `ring`, `straight`)

### Neue Felder

`read()` in `store.js` ergänzt fehlende Felder aus `DEFAULTS`. Ein neues Feld braucht dort also nur einen Standardwert. Ändert sich die Bedeutung eines vorhandenen Felds, gehört die Umrechnung ebenfalls in `read()`, wie bei `OLD_GOALS`.

## 10. Schnittstelle zwischen App und Interface

USB-MIDI auf Kanal 1. Die App erkennt das Interface am Gerätenamen: `NAMES` in `midi.js` sucht nach «pro micro», «arduino», «leonardo» oder «cw-trainer».

### Vom Interface zur App

| Meldung | Bedeutung |
|---|---|
| Note 60 On/Off | Punkt vom Paddle |
| Note 61 On/Off | Strich vom Paddle |
| Note 62 On/Off | Straight Key |
| Note 63 On/Off | Ring-Kontakt geschlossen oder offen, ohne Ton |
| CC 117, CC 118 | Längster Unterbruch eines Tastendrucks an Spitze oder Ring, in Schritten von 0,5 ms |
| CC 119 | Fassung der Schnittstelle, als Antwort auf CC 24 |

### Von der App zum Interface

| Meldung | Bedeutung | Wert |
|---|---|---|
| CC 7 | Lautstärke Seitenton | 0–10 |
| CC 20 | Tempo beim Geben | 10–20 WPM |
| CC 21 | Seitenton | 50–80, mal 10 Hz |
| CC 22 | Keyer-Modus | 0 = Iambic A, sonst B |
| CC 23 | Punkt und Strich vertauschen | 0 = nein, sonst ja |
| CC 24 | Taste | 0 = Straight Key, sonst Paddle |
| CC 25, 26, 27 | Tonhöhe der Stimmen 1 bis 3 | mal 10 Hz |
| CC 28 | Pegel Bandrauschen | 0–127 |
| CC 29 | Lebenszeichen für die Status-LED | Gültig so viele Sekunden, 0 = App beendet |
| CC 123 | Ruhe: Stimmen und Rauschen aus | beliebig |
| Note 64, 65, 66 On/Off | Ton der Stimmen 1 bis 3 | Anschlagstärke = Lautstärke |

### Ablauf und Regeln

- Beim Verbinden und nach jeder Änderung von Tempo, Ton oder Taste sendet die App CC 7 und 20 bis 24. CC 24 kommt zuletzt und löst die Antwort mit CC 119 und Note 63 aus.
- Ohne CC 119 nimmt die App Fassung 1 an. Ab Fassung 2 gibt das Interface Rufzeichen aus, ab Fassung 3 meldet es das Prellen, ab Fassung 4 steuert es die Status-LED.
- Ab Fassung 4 sendet die App jede Sekunde CC 29 mit dem Wert 3. Ist ihr Fenster verborgen, ist der Wert 100, weil der Browser dann die Zeitgeber drosselt. Beim Beenden folgt 0, danach sendet die App nichts mehr. Der Browser meldet «visibilitychange» nämlich erst nach «pagehide», eine 100 danach hielte die LED noch 100 Sekunden an. Bleibt das Lebenszeichen aus, gilt die App nach Ablauf der Zeit als getrennt.
- CC 29 zählt nicht als Meldung für die 3-Sekunden-Regel zu Stimmen und Rauschen. Älterer Interface-Software schickt die App darum kein Lebenszeichen, dort würde es die Regel aushebeln.
- Bleiben 3 Sekunden lang Meldungen aus, schaltet das Interface Stimmen und Rauschen ab. Darum wiederholt die App den Pegel des Bandrauschens jede Sekunde.
- Ist «Paddle» gewählt und der Ring 3 Sekunden geschlossen, fragt die App, ob ein Straight Key eingesteckt ist.
- Bei der Tonausgabe «Rechner» ist CC 7 immer 0.
- Im Rufzeichen-Training setzt die App CC 7 auf 0, solange das Rufzeichen läuft. Im Activator bleibt der Seitenton immer an.

Ändert sich die Schnittstelle, gehören `VERSION` im Programm des Interface, `midi.js`, `boardplayer.js`, `test/simulation.html` und Kapitel 10 dieses Dokuments gemeinsam angepasst.

## 11. Programm auf dem Interface

| Datei in `interface/cw-interface-test/` | Inhalt |
|---|---|
| `cw-interface-test.ino` | Interrupts, USB-MIDI, serieller Monitor, Einrichtung der Timer |
| `cw_core.h` | Entprellen, Keyer, Stimmen, Rauschen, Ausgabe, Status-LED, ohne Bezug zum Arduino |
| `sine_table.h` | Sinustabelle mit 1024 Werten |
| `messung.h` | Messprogramm für die Zahl der Stimmen |

### Anschlüsse

| Pin | Verwendung |
|---|---|
| 2 | Spitze: Punkt oder Straight Key |
| 3 | Ring: Strich |
| 9 | Ton, über 1 kΩ und danach 10 µF in Serie an den Kopfhörer, Pluspol des Kondensators zum Widerstand |
| 6 | Status-LED, freiwillig: Pin 6, 1 kΩ, langes Bein der LED, kurzes Bein an GND |
| GND | Masse für Taste und Kopfhörer |

Das ist die «Budget-Lösung», sie ist so aufgebaut und getestet. Der Kondensator sperrt den Gleichanteil. Der Widerstand gehört immer dazu. Verstärker, Aktivbox oder Funkgerät dürfen nicht angeschlossen werden. Das [Anschlussdiagramm](bilder/anschlussdiagramm.svg) zeigt den Aufbau.

### Zeitlicher Ablauf

| Takt (bei 16 MHz) | Aufgabe |
|---|---|
| 48 000-mal pro Sekunde (Timer 4) | Gibt den nächsten PWM-Wert aus, in Assembler |
| 16 000-mal pro Sekunde (Timer 3) | Berechnet Tonwerte: Seitenton, drei Stimmen, Rauschen |
| 2000-mal pro Sekunde, im selben Interrupt | Liest und entprellt die Kontakte, führt den Keyer |
| `loop()` | USB-MIDI, serieller Monitor |

Ton und Keyer laufen vollständig in Interrupts. Was am USB passiert, hält sie deshalb nicht auf. Ein Vorrat von vier Tonwerten überbrückt kurze Verspätungen.

### Verhalten

- **Entprellen Paddle:** Schliessen wirkt sofort, Öffnen erst nach 15 ms ohne Unterbruch.
- **Entprellen Straight Key:** Die erste Änderung wirkt sofort, dann ist der Kontakt 5 ms gesperrt.
- **Iambic B:** Ein gehaltener Gegenkontakt zählt erst nach 75 % des Punkts oder 45 % des Strichs. Neu gedrückt zählt er immer.
- **Klang:** Jeder Ton steigt und fällt während 8 ms, damit nichts klickt.
- **Ohne App:** Beim Einschalten gelten 15 WPM, 650 Hz, Lautstärke 5 und Iambic B. Ist der Ring schon geschlossen, gilt «Straight Key», sonst «Paddle».
- **Status-LED:** Ohne App blinkt sie einmal pro Sekunde, mit App leuchtet sie schwach. Beim Tasten leuchtet sie hell im Takt, bei Rufzeichen der App nie. Ohne App beginnt das Blinken erst eine Sekunde nach dem letzten Zeichen wieder. Die Logik steht in `StatusLight`, die Helligkeiten in `LIGHT_LEVELS`.
- **LED und Ton:** Die LED hängt am Kanal D von Timer 4, der auch den Ton ausgibt. `showLight()` schreibt deshalb direkt in die Register, `analogWrite()` und `digitalWrite()` sind an Pin 6 verboten. Geschrieben wird nur bei einem Wechsel, der Ton wird dafür weniger als 1 µs gesperrt. Ist keine LED angeschlossen, ändert sich nichts.

Mehr als drei Stimmen schafft das Board mit Bandrauschen nicht.

### Übersetzen und laden

Es gibt zwei Wege. Das Projekt ist für PlatformIO eingerichtet, mit der Arduino IDE geht es auch. Die Hilfe der App beschreibt beide.

> **Achtung:** Auf beiden Wegen muss das Modell stimmen (5 V/16 MHz oder 3,3 V/8 MHz). Mit der falschen Taktrate meldet sich ein Pro Micro nach dem Laden eventuell nicht mehr normal am USB.

**PlatformIO:** In Visual Studio Code den Ordner `interface` öffnen, in der Statusleiste die passende Umgebung wählen und auf «Upload» klicken. PlatformIO lädt Compiler und Bibliothek beim ersten Mal selbst herunter.

| Umgebung | Zweck |
|---|---|
| `promicro_5V` | Standard: Pro Micro mit 5 V/16 MHz |
| `promicro_3V3` | Pro Micro mit 3,3 V/8 MHz, nur übersetzt, nicht getestet |
| `micro` | Arduino Micro, nur übersetzt, nicht getestet |
| `messung` | Messprogramm für die Zahl der Stimmen, danach wieder `promicro_5V` laden |

**Direkt aus der App:** In der Hilfe unter «Morsetaste anschliessen» und in den Einstellungen unter «Version» in der Karte «Interface» lädt «Pro Micro FW laden» die fertig übersetzte Software aus `app/firmware/`. Geladen wird nur, wenn genau ein passendes Board steckt und der Haken bei 5 V/16 MHz gesetzt ist. Vor dem Löschen prüft die App Bootloader und Chip. Die erste Speicherseite schreibt sie zuletzt: Bricht etwas ab, bleibt das Board im Bootloader, und man kann es nochmals versuchen. Nach jeder Änderung an `cw-interface-test/` muss `interface/firmware-bauen.command` laufen, ein Test prüft das.

**Arduino IDE:**

1. Die Bibliothek MIDIUSB und das Boardpaket «SparkFun AVR Boards» installieren. Für das Boardpaket gehört diese Adresse in die Einstellungen unter «Zusätzliche Boardverwalter-URLs»: `https://raw.githubusercontent.com/sparkfun/Arduino_Boards/main/IDE_Board_Manager/package_sparkfun_index.json`
2. `interface/cw-interface-test/cw-interface-test.ino` öffnen.
3. Das Board «SparkFun Pro Micro», das Modell und den Port wählen.
4. Auf «Hochladen» klicken.

Geladen wurde bisher nur mit PlatformIO, der Weg mit der Arduino IDE ist nicht erprobt. Das Messprogramm gibt es nur mit PlatformIO.

Mit PlatformIO belegt `promicro_5V` 17 784 von 28 672 Bytes Programmspeicher (62 %) und 1058 von 2560 Bytes RAM (41 %).

### Serieller Monitor

115 200 Baud. Die Befehle sind `s`, `p`, `x`, `a`, `b`, `w18`, `t600`, `v5`, `i`, `n`, `l` und `h`. Die [Anleitung in `interface`](../interface/README.md) erklärt sie. Am nützlichsten ist `i`: Es zeigt Verzögerung, Prellen, Rechenzeit und die Zahl verspäteter Tonwerte.

Die Anzeige «Ton Fassung 9» zählt die Fassungen des Programms. Sie ist nicht dasselbe wie die Fassung 4 der Schnittstelle.

## 12. Bauen und Verteilen

Die Versionsnummer steht nur in `app/package.json`. Alle Bauprogramme lesen sie dort. Die Version von Electron steht in den Bauprogrammen für Mac und Linux als `VERSION`, das für Windows übernimmt sie vom zweiten.

### Mac

`app/mac-app-bauen.command` prüft die Prüfsumme von Electron, kopiert die App hinein, erzeugt das Symbol aus `icon.svg` und legt `app/dist/Dit2Summit.app` ab. Es braucht weder Node.js noch Internet. Eine vorhandene App in `dist` wird ersetzt, darum Dit2Summit vorher beenden.

Das Ergebnis läuft auf Macs mit Apple-Prozessor. Es ist nur lokal signiert, nicht mit einem Zertifikat von Apple. Auf einem fremden Mac ist deshalb mit einer Warnung zu rechnen.

### Linux

```bash
python3 app/linux-paket-bauen.py x64
```

Das Programm baut auf dem Mac ein `.deb` und ein `.tar.gz` in `app/dist/`. Mit `arm64` statt `x64` entsteht ein Paket für den Raspberry Pi mit 64-Bit-System. Das `.deb` installiert nach `/opt/Dit2Summit` und richtet bei Bedarf ein AppArmor-Profil ein, das neuere Ubuntu-Versionen verlangen.

Für Systeme ohne `.deb`, etwa Fedora und Arch, liegt im öffentlichen Repository `linux/install.sh`. Es lädt dasselbe Electron, prüft die Summe und installiert ins Benutzerverzeichnis (`~/.local/share/Dit2Summit`), `linux/uninstall.sh` entfernt es wieder. Electron-Version und Prüfsummen stehen im Skript selbst und müssen bei einer neuen Electron-Version zusammen mit `VERSION` in `linux-paket-bauen.py` nachgeführt werden. Neue Dateien der App müssen in beiden stehen (`FILES` und die Schleife im Skript). Der Schutzmechanismus von Electron braucht dort «user namespaces», das Skript prüft das vorher.

### Windows

```bash
python3 app/windows-paket-bauen.py
```

Das Programm baut auf dem Mac ein ZIP für PCs mit 64 Bit in `app/dist/`, nach dem Entpacken startet `Dit2Summit.exe`. Es braucht `electron-v45.8.2-win32-x64.zip` in `app/.electron/`. Dateiliste und Prüfung der Summe kommen aus `linux-paket-bauen.py`. Symbol, Name und Version schreibt die Klasse `Exe` selbst in den Abschnitt `.rsrc` der .exe. Die .exe ist nicht signiert, Windows warnt darum beim ersten Start. Beigelegt ist `windows-test.txt`, die englische Prüfliste für alle, die auf einem echten PC testen.

### Neue Dateien

Alle Bauprogramme kopieren eine feste Liste: `index.html`, `style.css`, `icon.svg`, `package.json`, `js`, `fonts`, `electron` und `firmware`, dazu `LICENSE` aus dem Hauptordner. Aus `interface` kommen `platformio.ini` und die Dateien `.ino` und `.h` in den Ordner `interface` der App. Das Mac-Bauprogramm schreibt mit `DIST_DIR` in einen anderen Ordner. Neue Dateien in `js/` und `fonts/` sind automatisch dabei. Ein neuer Ordner muss in die Bauprogramme für Mac und Linux und in `PUBLIC` in `electron/main.js`.

### Git

Nicht in Git sind `.electron/`, `dist/` und `.pio/`.

## 13. Tests

### Automatische Tests

`app/test.command` startet alle Tests mit der in Node.js eingebauten Testfunktion. Fehlt Node.js, verwendet es die Laufzeit aus Visual Studio Code. Stand dieses Dokuments: 188 Tests, alle bestanden.

| Datei in `app/test/` | Prüft |
|---|---|
| `kern.test.js` | Zeitplan, Decoder, Punkte, Ablauf eines Blocks, Rufzeichen, ADIF |
| `tempo.test.js` | Getrennte Tempi für Hören und Geben, Übernahme alter Daten |
| `activator.test.js` | Verstehen, QSO-Ablauf, Pile-up, S2S/P2P, Auswertung |
| `boardplayer.test.js` | Meldungen ans Interface, Abbruch, Lautstärke, drei Stimmen |
| `jodler.test.js` | Singstimme der Berggeiss: Länge, Lautstärke, jede Silbe |
| `riff.test.js` | Riff nach dem Jodler: Anschluss, Lautstärke, Takte, Pointe |
| `verspaetet.test.js` | Verspätete Tastenmeldungen zerlegen kein Zeichen |
| `seitenton.test.js` | Seitenton aus dem Rechner: Beginn, Länge, Stummschalten |
| `szenen.test.js` | Kurze Szenen: Lautstärke, Beschreibung und Text in allen Sprachen |
| `keyer.test.js` | Freies Geben |
| `plan.test.js` | Lernplan, Übungszeit, Lernziele, Wahl der Szene nach dem Training |
| `prellen.test.js` | Aufzeichnung des Prellens |
| `sprache.test.js` | Gleicher Aufbau der Texte in allen Sprachen, keine deutschen Reste auf Englisch und Französisch, geschützte Leerzeichen auf Französisch |
| `checkliste.test.js` | Die ganze App nach der Testcheckliste, siehe unten, dazu die Grenze für gespeicherte Einzelheiten, der volle Speicher und die Seiten auf Englisch |

### Testcheckliste, automatischer Teil

`checkliste.test.js` prüft 32 der 37 Punkte der [Testcheckliste](Testcheckliste.md) an der ganzen App, unter denselben Nummern. Ein unsichtbares Chrome öffnet dafür `simulation.html`, klickt, schreibt und tastet. Was die App ans Interface schickt, wird wieder in Rufzeichen übersetzt, der Test «hört» also mit. Fehlt Chrome, werden diese Tests übersprungen.

| Umfang | Punkte |
|---|---|
| Ganz | 1.1 bis 1.4, 1.6, 1.7, 3.1, 3.2, 3.4, 4.3 bis 4.5, 5.1, 5.2, 5.6, 6.2 bis 6.8 |
| Teilweise, ohne Klang, echte Kontakte und USB | 2.2, 2.4, 3.3, 4.1, 5.3 bis 5.5, 6.1, 6.9, 6.10 |
| Nur von Hand | 1.5, 2.1, 2.3, 2.5, 4.2 |

- **Eigene Daten.** Chrome bekommt einen leeren Datenordner, der danach gelöscht wird. Die Übungsdaten der App bleiben unberührt. Die Electron-Hülle und ihr Datenordner sind darum nicht geprüft, 4.5 gilt für das Speichern in Chrome.
- **Eigene Uhr.** `bedienung/seite.js` ersetzt die Uhr der Seite. Ein ganzer Block dauert so weniger als eine Sekunde, und das Ergebnis hängt nicht vom Tempo des Rechners ab.
- **Fester Zufall.** Jeder Lauf bekommt dieselben Rufzeichen. `SEED=7 app/test.command` nimmt andere.
- **Vertauschen bei 4.1** macht das Interface. Der Test bildet das nach und prüft nur, dass die App es richtig meldet und anzeigt. Das echte Programm prüft `pruefung.cpp`.

`bedienung/browser.js` startet Chrome und bietet die Handgriffe für die Tests, zum Beispiel `page.click()`, `page.key('CQ')` und `page.heard()`.

### Interface ohne Board

Die Logik des Interface lässt sich ohne Board prüfen, im Ordner `interface`:

```bash
c++ -std=c++11 pruefung/pruefung.cpp -o /tmp/pruefung && /tmp/pruefung
```

### Simulation

`app/test/simulation.html` zeigt die ganze App mit einem nachgebildeten Interface. Im Ordner `app` starten:

```bash
python3 server.py 8438
```

Danach `http://localhost:8438/test/simulation.html` öffnen. Port 8438 statt 8437 hält die Testdaten von den Daten getrennt, die Chrome beim normalen Start speichert. Mit `?alt` am Ende der Adresse verhält sich das Interface wie eines mit älterem Programm.

Befehle in der Konsole des Browsers:

| Befehl | Wirkung |
|---|---|
| `cw.gib('HB9ABC')` | Gibt einen Text mit 20 WPM, ein zweiter Wert ändert das Tempo |
| `cw.note(63, true)` | Schickt eine einzelne Note |
| `cw.prellen(117, 3)` | Meldet 3 ms Prellen an der Spitze |
| `cw.stecker(false)` | Trennt das Interface, `true` verbindet es wieder |
| `cw.empfangen` | Alle Meldungen der App ans Interface |

`cw.gib` kennt keine Leerschläge. Für mehrere Wörter den Befehl mehrmals aufrufen.

### Von Hand

Klang, Gefühl beim Geben und die echte Verbindung lassen sich nur mit Taste und Kopfhörer prüfen. Dafür gibt es die [Testcheckliste](Testcheckliste.md).

## 14. Erweitern: häufige Aufgaben

**Einstellung hinzufügen**

1. Standardwert in `DEFAULTS` in `store.js`
2. Beschriftung in `texte-de.js`, `texte-en.js` und `texte-fr.js`, bei Auswahlwerten auch in `werte`
3. `row()` oder `slider()` in der passenden Gruppe (`groups`) auf der Seite `einstellungen` in `app.js`, bei Reglern dazu ein Eintrag in `label()`
4. Erklärung für den Info-Knopf der Einstellung in `T.einstellungen.info`, unter ihrem Schlüssel. `row()` und `slider()` melden sie mit `explain()` selbst beim Info-Knopf der Seite
5. Betrifft sie das Interface: `send()` in `midi.js` und die Liste der Regler, die `configure()` auslösen

**Neues Übungsmodul**

1. Regeln in einer eigenen Datei ohne Bezug zum Bildschirm, mit `play`, `stop` und `clock` als Übergabe
2. Seite in `views` und Eintrag in `MODULES` in `app.js`
3. Karte auf der Seite `bereit` (Menü «Training»)
4. `key()` und `poll()` an die Verteilung in `app.js` anschliessen
5. Speichert es `sessions`, braucht es einen eigenen `type`. `plan.js`, `scoring.js`, `seiten.js` und `app.js` schliessen heute nur `activator` aus, alles andere zählt dort als Block.

**Text ändern**

Alle sichtbaren Texte der Oberfläche stehen in `texte-de.js`, `texte-en.js` und `texte-fr.js`, die Hilfe in `hilfetexte-de.js`, `hilfetexte-en.js` und `hilfetexte-fr.js`. Jede Änderung gehört in alle drei Sprachen, `sprache.test.js` meldet fehlende Einträge. Das App-Menü von macOS steht in `electron/main.js`. Auf Deutsch gilt Schweizer Rechtschreibung mit «ss» und « ». In der App heisst eine Runde mit 20 Rufzeichen «Block», nicht «Session», und der Ton der eigenen Taste «Seitenton». Auf Französisch steht vor `: ; ! ? %` und in « » ein geschütztes Leerzeichen, der Block heisst «série», der Straight Key «pioche», der Chaser «chasseur» und der Seitenton «tonalité latérale».

**Weitere Sprache**

1. `texte-en.js` und `hilfetexte-en.js` kopieren und übersetzen, `sprache` und `lang` anpassen
2. In `LANGUAGES` in `texte.js` eintragen, dann erscheint sie im Schalter
3. Namen der Sprache in `werte` jeder Textdatei ergänzen
4. Menü in `LABELS` in `electron/main.js`, Sprache des Rechners in `store.js` und die Prüfung in `sprache.test.js` ergänzen

**Kürzel oder Füllwort im Activator ergänzen**

In `activator.js` in `FILLER` und in beiden Listen von `ONLY_REPORT`, dazu ein Beispiel in `activator.test.js`. Soll es in der Hilfe stehen, auch in `kuerzel` in allen Dateien `hilfetexte-….js`.

**Vor dem Abschluss einer Änderung**

1. `app/test.command` ausführen
2. Die Seite in der Simulation ansehen
3. Bei Änderungen am Ton oder am Interface mit echter Taste prüfen
4. Dieses Dokument nachführen, wenn sich Verhalten, Daten oder Schnittstelle ändern

## 15. Fehlersuche

| Beobachtung | Ursache oder nächster Schritt |
|---|---|
| Tastensymbol grau und durchgestrichen | Das Interface ist nicht erkannt. USB-Datenkabel prüfen, dann den Gerätenamen mit `NAMES` in `midi.js` vergleichen. |
| Endlose Striche | Ein Straight Key steckt, gewählt ist «Paddle». |
| Rufzeichen kommen aus dem Rechner | Tonausgabe «Rechner» gewählt oder Programm auf dem Interface älter als Fassung 2. |
| Zusätzliche oder fehlende Punkte und Striche | «Tasten-Check» in den Einstellungen unter «Morsetaste» ansehen, im seriellen Monitor `l` und `i` verwenden. Fehlen neue Drücke in der Aufzeichnung ganz, ist eher ein Kontakt lose. |
| Knacken im Ton | Im Monitor `i`: Steigt «zu spaet» beim Geben, ist das Board überlastet. |
| Kein Ton, «Pin 9» bei 0 oder 100 % statt rund 50 % | Die PWM kommt nicht hinaus. Bei Timer 4 muss `TCCR4C` vor `TCCR4A` geschrieben werden. |
| Ein Rufzeichen gilt zu Unrecht als falsch | In den gespeicherten `sessions` stehen unter `tries` Eingabe, Grund und Timing jedes Fehlversuchs. |
| Punkte und Einstellungen scheinen weg | Chrome und App speichern getrennt. Sonst prüfen, ob einer der festen Namen aus Kapitel 4 geändert wurde. |
| Mac-App lässt sich nicht bauen | Die Meldung nennt die fehlende Datei in `.electron/`. |

Der serielle Monitor und die App können gleichzeitig laufen, USB-MIDI und serielle Schnittstelle sind getrennt.

## 16. Offene Punkte und bekannte Grenzen

**Noch nicht vorhanden oder nicht geprüft**

- Windows: Das Bauprogramm gibt es, auf einem echten PC wurde die App noch nie gestartet. Ungeprüft sind damit Start, Ton, Verzögerung und das Interface. Das direkte Laden auf den Pro Micro fehlt dort, `huelle.flasher` ist `null`.
- Unter Debian 13 läuft die App, auch mit Interface. Auf einem älteren Rechner (Core i5, USB-Tongerät, PipeWire) war die Tonausgabe «Rechner» spürbar verzögert, mit «Interface» lief es flüssig und fehlerfrei. Für solche Rechner gilt darum die Empfehlung «Interface». Eine stumme Messung dort ergab 23 bis 51 ms, mit `--audio-buffer-size=128` gleichmässig 17 bis 20 ms. `electron/main.js` setzt diesen Wert unter Linux selbst. Beim Startlogo bewegt die Grafikkarte unter Linux fertige Bilder der Höhenlinien (`falten.js`), weil das Bild sonst flackerte oder stockte. Auf den anderen Systemen bleibt es beim SVG.
- S2S und P2P sind automatisch getestet, aber noch nicht mit echter Taste bestätigt.
- Die Oberfläche gibt es auf Deutsch, Englisch und Französisch. Italienisch ist in Planung. Die französischen Texte hat noch niemand mit Französisch als Muttersprache gegengelesen.

**Grenzen im heutigen Code**

- Es gibt keine Funktion zum Sichern oder Übertragen der Daten.
- Das Programm für das Interface liegt der App ab 0.5.0 als Quellcode bei. Direkt laden kann die App nur auf dem Mac und unter Linux. Auf dem Mac ist es mit einem echten Pro Micro (5 V, Nachbau) erfolgreich getestet, auch unter Debian mit 0.6.3. Dort waren die Gruppe `dialout` und ein Neustart des Rechners nötig.
- Das Laden mit der Arduino IDE ist in der Hilfe und in [Kapitel 11](#übersetzen-und-laden) beschrieben, aber nicht erprobt.

## 17. Lizenzen

Diese Übersicht stützt sich auf die Lizenztexte und Angaben, die den verwendeten Fassungen beiliegen. Sie ist keine Rechtsberatung.

### Dit2Summit

Dit2Summit steht unter der MIT-Lizenz. Der Text liegt in der Datei [LICENSE](../LICENSE), `app/package.json` nennt sie ebenfalls. Autor ist René HB9HGW.

Wer eine Kopie erhält, darf das Programm verwenden, verändern, weitergeben und verkaufen. Copyright-Zeile und Lizenztext müssen dabei erhalten bleiben. Eine Gewährleistung oder Haftung gibt es nicht.

Die MIT-Lizenz gilt für den eigenen Code, nicht für die fremden Komponenten und Dateien in den folgenden Tabellen. Diese behalten ihre eigenen Lizenzen.

Die Copyright-Zeile lautet «Copyright (c) 2026 René Mederlet HB9HGW». Beide Bauprogramme legen die Datei neben den Programmcode, auf dem Mac nach `Contents/Resources/app/LICENSE`, unter Linux nach `resources/app/LICENSE`. Die Datei `LICENSE` eine oder zwei Ebenen darüber gehört zu Electron. Die vorhandenen Linux-Pakete bis 0.2.0 sind älter als diese Änderung und enthalten die Lizenz von Dit2Summit nicht.

### In der App enthalten

| Komponente | Fassung | Lizenz | Rechteinhaber | Lizenztext in der gebauten App |
|---|---|---|---|---|
| Electron | 45.8.2 | MIT | Electron contributors, GitHub Inc. | `LICENSE` |
| Chromium und weitere Teile von Electron, darunter FFmpeg | wie in Electron 45.8.2 | verschiedene, je Teil aufgeführt | je Teil aufgeführt | `LICENSES.chromium.html` |
| Barlow, Barlow Condensed | 1.408 | SIL OFL 1.1 | The Barlow Project Authors | `OFL-barlow.txt`, `OFL-barlowcondensed.txt` |
| B612 Mono, angepasst | 1.008 | SIL OFL 1.1 | The B612 Project Authors | `OFL-b612mono.txt` |
| Rubik | 2.300 | SIL OFL 1.1 | The Rubik Project Authors | `OFL-rubik.txt` |
| JetBrains Mono | 2.211 | SIL OFL 1.1 | The JetBrains Mono Project Authors | `OFL-jetbrainsmono.txt` |
| Höhenmodell Copernicus GLO-30, daraus berechnet sind Karte, Startlogo und App-Icon | | [Lizenz für Copernicus WorldDEM-30](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) | DLR e.V., Airbus Defence and Space GmbH | Quellenangabe in der Hilfe unter «Über Dit2Summit» |

- Die Lizenztexte der Schriften liegen in `app/fonts/`. Barlow, Barlow Condensed und B612 Mono gehören zum Stil «Topo», Rubik und JetBrains Mono zu «Abendrot».
- In B612 Mono hat die Null zusätzlich eine Diagonale. Das erlaubt die OFL, auch die geänderte Schrift bleibt unter der OFL. Keiner der fünf Lizenztexte nennt einen reservierten Schriftnamen.
- Die beiden Lizenzdateien von Electron liegen auf dem Mac in `Dit2Summit.app/Contents/Resources/`, unter Linux im Programmordner.
- Weitere fremde Bibliotheken enthält die App nicht.

Die Quellenangabe zum Höhenmodell lautet:

> Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

Dazu gehört der Haftungsausschluss, der in der Hilfe direkt danach steht.

### Im Programm auf dem Interface enthalten

Diese Teile werden beim Übersetzen in das Programm für den Pro Micro eingebunden. Sie liegen nicht im Repository, PlatformIO lädt sie herunter.

| Komponente | Fassung | Lizenz | Rechteinhaber |
|---|---|---|---|
| MIDIUSB | 1.0.5 | LGPL 2.1 oder neuer (laut README), `MIDIUSB.cpp` mit eigenem, freizügigem Lizenztext | Arduino LLC, Gary Grewal |
| Arduino-Kern für AVR | 5.4.0 (Paket von PlatformIO) | LGPL 2.1 oder neuer | Arduino und weitere, je Datei aufgeführt |
| avr-libc | aus toolchain-atmelavr 1.70300.191015 | BSD-artig | je Datei aufgeführt |

`platformio.ini` legt keine Fassung fest. Die Angaben entsprechen dem Stand vom 29. Dezember 2026.

### Nur Werkzeuge

PlatformIO, der Compiler AVR-GCC, Python, Node.js, Visual Studio Code und Google Chrome dienen nur zum Bauen und Prüfen. Sie sind in den Paketen nicht enthalten.

### Bei einer Weitergabe beachten

- **App:** Die eigene Datei `LICENSE`, die Lizenzdateien von Electron, die OFL-Texte und die Quellenangabe zum Höhenmodell müssen dabei bleiben. Beide Bauprogramme nehmen alle diese Dateien mit.
- **Fertig übersetztes Programm für das Interface:** Es liegt ab 0.6.0 der App bei, mit `LIZENZEN.txt` und `LGPL-2.1.txt` in `app/firmware/`. Damit gelten auch die Bedingungen der LGPL. Dazu gehören der Lizenztext, ein Hinweis auf die Bibliotheken und die Möglichkeit, das Programm mit einer geänderten Bibliothek neu zu bauen. Mit dem Quellcode in `interface` ist der letzte Punkt erfüllbar.

Kommt eine Schrift, Bibliothek oder Datenquelle dazu, gehört sie in diese Tabellen, ihr Lizenztext ins Paket und bei Schriften auch in die Hilfe unter «Über Dit2Summit».
