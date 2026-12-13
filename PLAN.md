# SHOWhisper – Plan

Lokale, cross-platform Diktat-App (Mac + Windows) mit Whisper STT,
Menubar-Integration und einem schwebenden Overlay-Effekt.

---

## Stack

| Aufgabe              | Library                         | Begründung                                      |
|----------------------|---------------------------------|-------------------------------------------------|
| App-Shell + Tray     | `electron`                      | Built-in Tray, globalShortcut, BrowserWindow    |
| Hotkey (Toggle)      | Electron `globalShortcut`       | OS-Hotkey-API, kein blockierender Event-Tap       |
| Audio aufnehmen      | Web Audio API (Renderer)        | Browser-nativ, kein extra Package               |
| STT                  | `@huggingface/transformers`     | Whisper via ONNX, reines JS, kein nativer Build |
| Text einfügen        | `@nut-tree/nut-js`              | Cross-platform Tastatur-Simulation (⌘V/Ctrl+V)  |
| Settings persistieren| `electron-store`                | Modell-Auswahl + Overlay-Position               |
| Packaging            | `electron-builder`              | Mac (.dmg) + Windows (.exe) out of the box      |

---

## Dateistruktur

```
SHOWhisper/
├── PLAN.md
├── package.json
├── electron-builder.yml
├── main.js                  – Hauptprozess (Tray, Hotkey, Whisper, Paste)
├── preload.js               – Context Bridge (IPC Main ↔ Renderer)
├── overlay.html             – Pill-Overlay UI
├── overlay.css              – Styles (Frosted Glass, Animationen)
├── overlay-renderer.js      – Renderer-Logik (Audio, Waveform, States)
└── assets/
    ├── tray-idle.png        – Tray Icon
    └── tray-recording.png   – Tray Icon rot
```

---

## Architektur

```
main.js (Main Process)
├── Tray
│   └── Menü: Modell wählen (tiny/base/small/medium/large) + Beenden
├── globalShortcut ⌥Space (Toggle) → Renderer: "start-recording" / "stop-recording"
├── IPC Handler: "audio-ready"
│   ├── @huggingface/transformers (Whisper, Modell im RAM gehalten)
│   └── transkribierter Text → @nut-tree/nut-js → ⌘V / Ctrl+V
└── electron-store: Modell-Auswahl + Overlay-Position

preload.js (Context Bridge)
└── exposes: onStart, onStop, sendAudio, onTranscribing, onDone

overlay.html + overlay-renderer.js (Renderer Process)
├── MediaRecorder (getUserMedia) → WAV Buffer
├── AnalyserNode → Waveform-Animation (echte Audiodaten)
└── States: hidden → recording (Pill expandiert) → transcribing → done flash → hidden
```

---

## Overlay Design – "The Pill"

Schwebende, abgerundete Kapsel, immer on-top, frei positionierbar (Position
wird gespeichert). Unsichtbar bis ⌥Space gedrückt wird.

### States

**Recording**
- Hintergrund: `#1a1a1a`, roter Glow (`box-shadow: 0 0 30px rgba(255,50,50,0.4)`)
- Waveform: Echtzeit-Balken aus `AnalyserNode`, Rot→Orange Gradient
- Pill expandiert smooth via CSS transition

**Transcribing**
- Hintergrund wechselt auf Indigo/Blau
- Shimmer-Animation + Text "Wird transkribiert..."
- Spinner

**Done**
- Kurzes grünes `✓` Flash (~600ms)
- Pill schrumpft und verschwindet

### Technisch
```
BrowserWindow:
  transparent: true
  frame: false
  alwaysOnTop: true
  hasShadow: false
  webPreferences: { preload }

Drag: -webkit-app-region: drag
Position: gespeichert in electron-store, default: unten zentriert
```

---

## Modell-Auswahl

Im Tray-Menü wählbar. Modell wird beim Wechsel neu geladen (einmaliger Download).
Aktuell aktives Modell hat Haken.

| Modell    | Größe  | RAM    | Latenz (M1) | Deutsch |
|-----------|--------|--------|-------------|---------|
| tiny      | 75 MB  | ~125MB | ~0.5s       | ⚠️      |
| base      | 150 MB | ~250MB | ~1s         | ✅      |
| small     | 450 MB | ~700MB | ~2-3s       | ✅✅    |
| medium    | 1.5 GB | ~2.5GB | ~6-8s       | ✅✅✅  |
| large-v3  | 3 GB   | ~4.5GB | ~15s        | 🏆      |

Default: `small`

---

## Flow (Toggle)

```
⌥Space drücken (1x)
  → Pill erscheint (fade in), expandiert
  → MediaRecorder startet
  → Waveform animiert live

⌥Space drücken (2x, nochmal)
  → MediaRecorder stoppt → WAV Buffer → IPC → Main
  → Pill: Transcribing-State
  → Whisper transkribiert
  → Text → Clipboard
  → @nut-tree/nut-js simuliert ⌘V (Mac) / Ctrl+V (Windows)
  → Pill: Done-Flash (✓, grün, 600ms)
  → Pill verschwindet

Overlay verschieben:
  → Pill anklicken und ziehen (jederzeit, auch im Idle-State wenn sichtbar)
  → Position wird live in electron-store gespeichert
```

---

## Packaging

```bash
# Dev
npm start

# Build Mac (.dmg) + Windows (.exe)
npm run build
```

### DMG bauen und ausliefern (macOS)

1. `npm run build -- --mac --arm64 --publish never` baut ein lokales DMG für Apple Silicon mit Ad-hoc-Signatur.
2. Prüfe das Paket mit `dist/mac-arm64/SHOWhisper.app/Contents/MacOS/SHOWhisper --smoke-test` und teste Hotkey, Diktat und Einfügen.
3. Für einen signierten Testlauf wähle in GitHub Actions **Build → Run workflow → main** und aktiviere die Mac-Signierung. Die [Anleitung zur Signierung](docs/mac-signing.md) beschreibt den Ablauf und die Prüfung auf dem eigenen Mac.
4. Bei einem zur Version in `package.json` passenden Versions-Tag prüft GitHub vor der Veröffentlichung die SCALARA-Signaturen und Apples Notarisierung für App und DMG. Die Installationsdatei heißt `SHOWhisper-<Version>-mac-arm64.dmg`.

---

## Offene Punkte (v2)

- Auto-Update via `electron-updater`
- Transkriptions-History (letzten N Texte anzeigen)
- Mehrsprachigkeit (aktuell: Deutsch fest, auto-detect optional)
- Custom Hotkey (aktuell: ⌥Space fest)
