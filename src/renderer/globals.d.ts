// Type-only declarations for the APIs the preload scripts expose on `window`
// via contextBridge (see src/preload/*.js). No runtime code — this file only
// teaches the type checker about the bridges the sandboxed renderers use.

type Language = 'german' | 'english' | 'french'

/** Progress/status payload pushed from the main process during model loading. */
interface ModelLoadingData {
  status: 'progress' | 'ready' | 'error' | string
  progress?: number
  file?: string
  loaded?: number
  total?: number
  [key: string]: unknown
}

interface WhisperBridge {
  onStartRecording(cb: (config: { id: number, native: boolean, microphone: string, testAudio: Uint8Array | undefined }) => void): void
  control(id: number, cancel: boolean): void
  onStopRecording(cb: (cancel: boolean) => void): void
  onTranscribing(cb: () => void): void
  onSummarizing(cb: (mode: string) => void): void
  onDone(cb: (result: string) => void): void
  onModelLoading(cb: (data: ModelLoadingData) => void): void
  sendChunk(id: number, pcm: Float32Array, final: boolean, preview?: boolean): void
  onLiveText(cb: (text: string) => void): void
  recordingFailed(id: number, message: string): void
  overlayReady(): void
  getLanguage(): Promise<Language>
  onLanguageChanged(cb: (lang: Language) => void): void
}

interface I18nBridge {
  t(lang: Language, key: string, vars?: Record<string, string | number>): string
}

interface Window {
  whisper: WhisperBridge
  i18n: I18nBridge
}

/** Pure audio helpers from src/shared/audio.js, loaded as a classic <script>
 *  before overlay-renderer.js (sets globalThis.ShowAudio in the browser). */
declare var ShowAudio: typeof import('../shared/audio.js')

declare var ShowCapture: typeof import('../shared/capture.js')
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void
