<div align="center">
  <img src="assets/icon.png" alt="SHOWhisper" width="128" height="128" />
  <h1>SHOWhisper</h1>
  <p><strong>Local, private voice dictation for macOS, Windows &amp; Linux.</strong></p>
  <p>Press a hotkey, speak, and your words are transcribed on-device with Whisper and pasted into whatever app you're in. Your audio and text are processed locally. No account is required.</p>

  <p>
    <a href="https://github.com/adziendziolD/SHOWhisper/releases/latest"><img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20Download-latest%20release-2ea44f?style=for-the-badge" alt="Download the latest release" height="40" /></a>
  </p>

  <p>
    <a href="https://github.com/adziendziolD/SHOWhisper/releases/latest"><img src="https://img.shields.io/github/v/release/adziendziolD/SHOWhisper?label=release" alt="Latest release" /></a>
    <a href="https://github.com/adziendziolD/SHOWhisper/releases"><img src="https://img.shields.io/github/downloads/adziendziolD/SHOWhisper/total?label=downloads" alt="Downloads" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/adziendziolD/SHOWhisper" alt="MIT license" /></a>
    <img src="https://img.shields.io/badge/platforms-macOS%20(Apple%20Silicon)%20%7C%20Windows%20%7C%20Linux-blue" alt="Platforms: macOS (Apple Silicon), Windows, Linux" />
  </p>

  <!-- Demo GIF: record it following docs/demo-script.md, save as docs/demo.gif, then uncomment:
  <img src="docs/demo.gif" alt="SHOWhisper demo: press ⌥Space, speak, the text appears at the cursor" width="720" />
  -->
</div>

---

## Install

**→ [Download the latest release](https://github.com/adziendziolD/SHOWhisper/releases/latest)**, or use one of the one-liners below. All builds are free and open source; they just aren't signed with paid Apple/Microsoft certificates, so the OS asks for confirmation once (the Homebrew cask and install scripts handle that for you on macOS).

### macOS (Apple Silicon, macOS 12+)

| Method | How |
|--------|-----|
| **Homebrew** (recommended) | `brew tap adziendziolD/showhisper https://github.com/adziendziolD/SHOWhisper && brew install --cask showhisper` |
| Install script | `curl -fsSL https://raw.githubusercontent.com/adziendziolD/SHOWhisper/main/scripts/install-mac.sh \| bash` |
| Manual | Download `SHOWhisper-<version>-mac-arm64.dmg`, drag **SHOWhisper** into **Applications**, then follow the [Gatekeeper steps](#installing-the-app-manually-macos-dmg) below. |

> Intel Macs are **not supported**: the ONNX runtime used for Whisper (`onnxruntime-node`) ships no Intel macOS build.

### Windows (10/11, x64)

| Method | How |
|--------|-----|
| **Installer** | Download and run `SHOWhisper-<version>-windows-x64-setup.exe`. |
| PowerShell one-liner | `irm https://raw.githubusercontent.com/adziendziolD/SHOWhisper/main/scripts/install-windows.ps1 \| iex` |

The installer is per-user (no admin rights). SmartScreen may show *"Windows protected your PC"* because the build isn't signed with a paid certificate — click **More info → Run anyway**.

### Linux (x86_64)

| Method | How |
|--------|-----|
| **AppImage** (any distro, auto-updates) | `curl -fsSL https://raw.githubusercontent.com/adziendziolD/SHOWhisper/main/scripts/install-linux.sh \| bash` — or download `SHOWhisper-<version>-linux-x86_64.AppImage`, `chmod +x` it and run it. |
| **.deb** (Debian/Ubuntu) | Download `SHOWhisper-<version>-linux-amd64.deb`, then `sudo apt install ./SHOWhisper-<version>-linux-amd64.deb`. |

Honest notes for Linux:

- **X11:** the global hotkey and auto-paste work as on the other platforms.
- **Wayland:** the global hotkey goes through the desktop's *GlobalShortcuts* portal (your desktop may ask you to confirm the shortcut). Auto-paste (simulated <kbd>Ctrl</kbd>+<kbd>V</kbd>) may only work in XWayland apps — otherwise the text simply stays on the clipboard for a manual paste.
- <kbd>Alt</kbd>+<kbd>Space</kbd> is bound to the window menu on GNOME and KDE by default; free it in your keyboard settings if the hotkey doesn't trigger.
- GNOME needs the *AppIndicator* extension (preinstalled on Ubuntu) to show tray icons.
- AppImages need FUSE 2: `sudo apt install libfuse2t64` (Ubuntu 24.04+) or `libfuse2` (older).

### After installing

1. Quit any earlier copy from the menu bar before starting a new build.
2. Allow **Microphone** access. On macOS, **Accessibility** enables pasting at the cursor. Without it, use <kbd>⌘</kbd> <kbd>V</kbd> to paste the copied text yourself.
3. Choose a language and [model](#models) in setup. After the first download you can dictate offline. On Apple Silicon the suggested model is Large v3 or Large v3 Turbo, depending on memory.
4. Put the cursor in a text field. Press <kbd>⌥</kbd> <kbd>Space</kbd>, speak, then press the shortcut again. The menu bar icon opens settings, recent dictations and file transcription.

## Updating

| Platform | How updates arrive |
|----------|--------------------|
| **Windows**, **Linux AppImage** | Automatic: SHOWhisper checks for updates in the background, downloads them and asks to restart (or installs on the next quit). |
| **macOS** | You get a notification with a link to the new release. With Homebrew, run `brew upgrade --cask showhisper`; with the install script, simply run it again. |
| **Linux .deb** | You get a notification with a link to the new release; install the new `.deb` the same way. |

On macOS, version checks are **off by default**. You can enable or disable them under **Settings → General**. The change applies on the next launch. When enabled, the app checks GitHub at startup and periodically. Audio and transcripts are never included in an update check.

## Features

- **Dictation in any app.** Choose a microphone in Settings once access is granted. Use a global shortcut or the menu bar to start and finish. The floating recorder shows elapsed time, input level and a live preview. Drag to move it, click ✓ to finish or × to discard.
- **Recognition on Apple Silicon.** [whisper.cpp](https://github.com/ggml-org/whisper.cpp) runs the multilingual Large v3 models with Metal and [Silero VAD](https://github.com/snakers4/silero-vad). The model card shows the active device. CPU fallback is available.
- **25 selectable languages and automatic detection.** Set the language of your speech independently of the German, English or French interface.
- **Dictionary and voice commands.** Supply names and technical terms to the recognizer. Use spoken quotes, line breaks, paragraphs and automatic replacements.
- **Local AI actions.** Summarize, polish, draft e-mail, extract bullet points or translate to English with a local GGUF model.
- **Copy or paste.** You can turn off automatic insertion. Search, copy or delete any of the last 30 dictations in Settings. Disabling history clears the local history file.
- **Files and subtitles.** Drag audio or video into the file window. Edit and save the text, generate a summary or export timed SRT and WebVTT subtitles with either native model.

## Dictating quotes

Whisper can't tell direct speech from description on its own, so you mark it by voice. Speak an *open* phrase, the quoted words, then a *close* phrase, and the app rewrites them into the correct quotation marks for the selected transcription language.

Example (German): saying *“Er sagte Zitat Anfang das ist unmöglich Zitat Ende”* produces **Er sagte „das ist unmöglich“**.

| Language | Open (say one of) | Close (say one of) | Result |
|----------|-------------------|--------------------|--------|
| German   | „Zitat Anfang“, „Anführungszeichen auf“ | „Zitat Ende“, „Anführungszeichen zu“ | `„…“` |
| English  | “open quote”, “begin quote”, “quote” | “close quote”, “end quote”, “unquote” | `“…”` |
| French   | « ouvrez les guillemets », « ouvrir les guillemets », « citation » | « fermez les guillemets », « fermer les guillemets », « fin de citation » | `« … »` |

Marker matching is case-insensitive and tolerates the commas Whisper tends to insert. It's always on and only changes text when you actually speak a marker.

## Voice commands & custom vocabulary

Say a layout command and it becomes a line break (can be switched off in **Settings**):

| Language | Line break | Paragraph |
|----------|------------|-----------|
| German   | „neue Zeile“ | „neuer Absatz“ |
| English  | “new line” | “new paragraph” |
| French   | « nouvelle ligne », « à la ligne » | « nouveau paragraphe » |

Under **Settings → Dictionary**, enter names or technical terms one per line (up to 500 characters). Large v3 and Turbo receive these terms as recognition hints for dictation and files. A hint can improve spelling without forcing a particular result.

Use the separate replacements field for explicit corrections, one `heard => correct` rule per line. For example, `show whisper => SHOWhisper`. These rules match whole words case-insensitively and apply after spoken quotes and layout commands in dictation.

## AI actions (summary, polish, e-mail, …)

Press <kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>Space</kbd> (instead of <kbd>⌥</kbd> <kbd>Space</kbd>) to dictate **and** let a local LLM process the text. What it does is chosen in **Settings → AI action**:

| Action | Result |
|--------|--------|
| Summarize *(default)* | A few concise sentences in the language you spoke |
| Polish | Grammar, punctuation and filler words fixed — wording kept |
| E-mail | A ready-to-send e-mail with greeting and closing (placeholders instead of invented facts) |
| Bullet points | One idea per line |
| Translate to English | Natural English translation |

With automatic insertion, the **result** is pasted at your cursor and the **full transcript** stays on your clipboard. In copy-only mode the clipboard holds the result.

The AI action runs fully offline. The first time you use it, a GGUF model is downloaded once (~2.5 GB) and cached under the app's user-data directory (`llm-cache`); after that it works with no network. The default model is [`Qwen3-4B-Instruct-2507`](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF) (a current, multilingual, non-thinking instruct model). To use a different model, set the store key `llmModelUri` to any node-llama-cpp `hf:owner/repo:quant` URI or a local `.gguf` path.

> Summaries need noticeably more RAM than dictation (a 4B Q4 model uses roughly 2.5–3.5 GB). On a 16 GB machine, prefer a smaller Whisper model if you summarize a lot.

## Transcribing a file

Choose **Transcribe file…** from the tray menu, or drag a media file onto the result window. The file is decoded with a bundled ffmpeg (so any common container/codec works — mp4, mov, mkv, webm, mp3, m4a, wav, …) and transcribed with Whisper. The result window shows the transcript with **Copy**, **Save…**, and a **Summarize** button (same local LLM as above).

Choose a file model independently from the dictation model. Changing it re-transcribes the current file. A file job uses the worker exclusively. You can cancel it and resume dictation. The worker reloads the dictation model after a switch.

Large v3 and Turbo stream the audio from ffmpeg in windows of up to two minutes and select a quiet point near each boundary. This bounds PCM memory even for long recordings. **Save** writes your current edited text. **SRT** and **WebVTT** use the original recognition segments with their timings and dictionary replacements. Review timestamps and proper names before publishing subtitles.

## Hotkeys

Both hotkeys are global (work in any app) and toggle: press once to start recording, press again to stop. On macOS <kbd>⌥</kbd> is Option; on Windows and Linux it's <kbd>Alt</kbd>.

| Hotkey | Action |
|--------|--------|
| <kbd>⌥</kbd> <kbd>Space</kbd> | **Dictate.** Transcribe your speech and paste it at the cursor. |
| <kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>Space</kbd> | **Dictate + AI action.** Transcribe, run the chosen AI action (summary by default), paste the result; the full transcript stays on the clipboard. |

Both combos can be changed in **Settings** (click the field, press the new combination); the AI hotkey can also be switched off. If a combo is taken by another app, SHOWhisper keeps the previous one and tells you.

## How it works

The app registers shortcuts through Electron’s `globalShortcut`. The recorder uses a 16 kHz mono AudioWorklet. Stopping flushes the last partial block, then releases the microphone.

For the native models a preview starts after about 2.4 seconds of continuous speech. Later previews include the phrase so far. The final pass works on the original samples, so previews cannot duplicate text. Longer phrases are committed on a pause or split near a quiet point at about 26 seconds. Silero filters non-speech before decoding.

A separate Node process handles media decoding, model changes and local AI. It communicates with a persistent whisper.cpp process over stdin and stdout on Apple Silicon. Audio stays in memory during dictation. The native engine warms up at load time. File transcription uses beam search and segment timestamps. The ONNX models use [Transformers.js](https://github.com/huggingface/transformers.js).

## Requirements

- macOS 12+ on **Apple Silicon** (M1 or newer — Intel Macs aren't supported), Windows 10/11 (x64), or Linux x86_64 (X11 recommended, see the [Linux notes](#linux-x86_64))
- [Node.js](https://nodejs.org/) 22+ and npm for building from source
- On Apple Silicon, building from source also requires Xcode Command Line Tools and CMake 3.24 or newer. The packaged app includes the compiled engine, ffmpeg, Silero and the Node runtime.

### Permissions (macOS)

On first launch macOS will ask for these permissions:

| Permission | Why | Where to grant |
|------------|-----|----------------|
| **Microphone** | recording your voice (required) | System Settings → Privacy & Security → Microphone |
| **Accessibility** | simulated paste of the transcript (optional: without it the text stays on the clipboard for a manual paste) | System Settings → Privacy & Security → Accessibility |

## Installing the app manually (macOS `.dmg`)

> Using Homebrew or the install script? Then you can skip this section — both remove the quarantine flag for you, so the app opens without any prompt.

The `.dmg` is **ad-hoc signed but not notarized** (building a notarized release needs a paid Apple Developer account). It runs perfectly fine, but macOS Gatekeeper shows a warning on the very first launch that you have to click past **once**. This is expected — follow the steps below.

1. **Download** `SHOWhisper-<version>-mac-arm64.dmg` (Apple Silicon — M1/M2/M3/M4 or newer).
2. **Open the `.dmg`** and drag **SHOWhisper** into your **Applications** folder.
3. **First launch — get past Gatekeeper.** Double-clicking will say *"SHOWhisper cannot be opened because Apple cannot check it for malicious software"* (or *"is damaged"* on Apple Silicon). Do **one** of these once:
   - **Right-click** (or Control-click) the app in Applications → **Open** → **Open** in the dialog, **or**
   - open it once normally, then go to **System Settings → Privacy & Security** and click **Open Anyway**, **or**
   - run in Terminal: `xattr -cr /Applications/SHOWhisper.app` and open it normally.

   After this one-time confirmation it launches like any other app.
4. **Grant permissions** when prompted — **Microphone** (required) and, for auto-paste, **Accessibility** (see the table above).
5. **Load a speech model** in setup. If you also use the AI action, its separate model downloads on first use (about 2.5 GB). Both are cached on the Mac.

## Getting started (from source)

```bash
git clone https://github.com/adziendziolD/SHOWhisper.git
cd SHOWhisper
npm ci
npm run fetch-node   # standalone Node runtime for the inference worker
npm start
```

On Apple Silicon, `npm start`, `npm run dev` and `npm run build` automatically build the helper. The first build fetches whisper.cpp v1.9.6 from a pinned archive and validates its SHA-256 and the bundled Silero v6.2.0 weights. Subsequent builds reuse `build/engine`.

## Models

Use **Settings → Models** or the tray menu. Start with **Large v3** for detailed dictation on a Mac with at least 16 GB of memory. **Turbo** is useful for quicker feedback or a smaller memory footprint. Listen to a sample of your own recordings when choosing a model, especially for accents and specialist vocabulary.

| Model | Runtime | Suggested use |
|---|---|---|
| [Whisper Large v3](https://huggingface.co/openai/whisper-large-v3) · 3.1 GB | whisper.cpp with Metal or CPU | Apple Silicon with 16 GB or more, file transcription |
| [Whisper Large v3 Turbo](https://huggingface.co/openai/whisper-large-v3-turbo) · 1.6 GB | whisper.cpp with Metal or CPU | Low-latency dictation, Macs below 16 GB |
| Tiny, Base, Small, Medium, Large v1 | ONNX | Existing profiles and cross-platform use. Small is the default on Windows and Linux. |

The native downloads use pinned [GGML weights](https://huggingface.co/ggerganov/whisper.cpp) and support resuming. Size and SHA-256 are checked before a download becomes available. The Mac cache is under `~/Library/Application Support/SHOWhisper/model-cache/ggml`. ONNX models use a separate [Xenova](https://huggingface.co/Xenova) cache. The model manager shows sizes and can remove unused speech models.

Profiles using Large v1 (`large`) switch once to Large v3 when its weights are already cached on the Mac. The matching file model follows that switch. All previous models remain selectable. Other existing selections are kept.

## Building installers

```bash
npm run build
```

Output lands in `dist/`: `.dmg` on macOS, NSIS `.exe` on Windows, `.AppImage` + `.deb` on Linux. Build on the platform you're targeting — the native modules (onnxruntime-node, nut-js/libnut, node-llama-cpp, ffmpeg-static) are installed by `npm install` for the host OS/arch only. `npm run build` first fetches the standalone Node.js runtime for the inference worker (`scripts/fetch-node.js`, pinned version, SHA-256 verified) into `build/node/`; it ships as `resources/node`.

```bash
npm run build -- --mac --arm64   # macOS (Apple Silicon)
npm run build -- --win --x64     # Windows
npm run build -- --linux --x64   # Linux: AppImage + deb
```

On Linux, the `.deb` build needs no extra tools (electron-builder downloads `fpm`); running the app needs `libxtst6` and `libx11-6` for auto-paste.

Releases are built by GitHub Actions (`.github/workflows/build.yml`) when a `v*` tag is pushed: every packaged app is smoke-tested (`--smoke-test` loads all native modules), the installers plus the auto-update metadata (`latest*.yml`) are attached to the release, and the Homebrew cask in `Casks/` is bumped automatically. The tag must match the `version` in `package.json`.

> **After building, launch the packaged app once and run the full flow** (hotkey → model load → dictation → paste) — native modules only fully exercise in the packaged build, not just `npm start`.

### Code signing & notarization (macOS)

Local builds use an ad-hoc signature. The signing hook preserves `-` literally, even if a local development certificate contains a hyphen in its name. The default build is not notarized. To distribute a notarized build, configure a Developer ID signing identity, hardened runtime, entitlements and notarization credentials in your release environment.

## Development

```bash
npm run fetch-node  # once: the worker's Node runtime (without it, dev falls back to a utilityProcess)
npm run dev         # electron with NODE_ENV=development + devtools + verbose logs
npm run lint        # eslint
npm run typecheck   # tsc --noEmit (JSDoc-typed JS)
npm test            # unit tests (node:test)
npm run e2e         # macOS synthetic German and English dictation
npm run e2e:media   # Apple Silicon file, cancellation, model switch and silence tests
```

`SHOWhisper --smoke-test` loads the packaged dependencies, including the native helper and VAD on Apple Silicon. It exits with status 0 or 1.

The dictation test feeds synthetic speech from macOS `say` through a temporary MediaStream, the live AudioWorklet, IPC, recognition and post-processing. It uses a temporary profile with a shared speech-model cache, prints the result and leaves the clipboard unchanged. Test a physical microphone, global hotkey and insertion into a second app separately.

The media test requires both native models in the cache. Set `TEST_LLM=1` to also exercise the default Qwen model. To test a packaged build from the project directory, set `APP` to the executable.

```bash
export APP="$PWD/dist/mac-arm64/SHOWhisper.app/Contents/MacOS/SHOWhisper"
MODEL=large-v3-turbo bash scripts/e2e-mac.sh
TEST_LLM=1 node scripts/e2e-media.js
```

Normal release builds omit dictation text from the log. Development and explicit dictation tests can log recognized text. Use synthetic or non-sensitive test audio.

### Measuring German dictation quality

Use the [German FLEURS test split](https://huggingface.co/datasets/google/fleurs/tree/main/data/de_de) (Google, CC BY 4.0). Put `test.tsv` and the extracted `test/` folder in one local directory. Run the following after building the helper and caching the desired model. The same `APP` variable selects the packaged engine.

```bash
node scripts/benchmark-mac.js /path/to/de_de
MODEL=large-v3-turbo node scripts/benchmark-mac.js /path/to/de_de
```

The benchmark scores the first 32 matching WAVs of up to 26 seconds in filename order, with German selected. It compares recognized words to the original reference text after lowercasing, treating ß as ss and splitting on punctuation and whitespace. It reports word error rate (insertions, deletions and substitutions divided by reference word count) and elapsed recognition time, excluding startup and file decoding. This small sample of read speech is a regression check. Microphone conditions, accents and spontaneous conversation can produce different results.

## Roadmap

- Linux arm64 builds
- Push-to-talk (needs a key-up event; `globalShortcut` only reports key-down, and a global keyboard hook is deliberately avoided)

## Tech stack

Electron · [whisper.cpp](https://github.com/ggml-org/whisper.cpp) with Metal · Silero VAD · [node-llama-cpp](https://github.com/withcatai/node-llama-cpp) · ffmpeg · [@huggingface/transformers](https://github.com/huggingface/transformers.js) (Whisper via ONNX) · [@nut-tree-fork/nut-js](https://github.com/nut-tree/nut.js) (paste simulation) · electron-store · electron-builder · electron-updater

## License

[MIT](LICENSE) © Adziendz
