/* Renderer – runs in the BrowserWindow (overlay) */

const pill        = /** @type {HTMLElement} */ (document.getElementById('pill'))
const canvas      = /** @type {HTMLCanvasElement} */ (document.getElementById('waveform'))
const timerEl     = /** @type {HTMLElement} */ (document.getElementById('rec-timer'))
const ctx         = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
const loadingBar  = /** @type {HTMLElement} */ (document.getElementById('loading-bar-fill'))
const loadingPct  = /** @type {HTMLElement} */ (document.getElementById('loading-pct'))
const liveTextEl  = /** @type {HTMLElement} */ (document.getElementById('live-text'))

/**
 * One recording. Everything lives on this object (not in module globals) so a
 * stop that is still draining/flushing can never touch a recording the user
 * already started right after it.
 * @typedef {{
 *   id: number,                        // assigned by main
 *   stream: MediaStream | null,
 *   ctx: AudioContext | null,
 *   node: AudioWorkletNode | null,
 *   capture: InstanceType<typeof ShowCapture.Capture>,
 *   total: number,
 *   drained: (() => void) | null,
 *   stopped: boolean,
 *   failed: boolean,
 * }} Recording
 */
/** @type {Recording | null} */
let rec = null
/** @type {number | null} */
let animFrameId   = null
/** @type {AnalyserNode | null} */
let analyser      = null
/** @type {ReturnType<typeof setInterval> | null} */
let timerInterval = null
let startTime     = 0

// ── State Machine ─────────────────────────────────────────────────────────────

function setState(state) {
  pill.className = state // 'loading' | 'recording' | 'transcribing' | 'done' | ''
}

// ── Model loading ─────────────────────────────────────────────────────────────

function handleModelLoading(data) {
  if (rec || pill.matches('.transcribing, .summarizing')) return
  if (data.status === 'loading' || data.status === 'progress') {
    setState('loading')
    const pct = Math.round(data.progress || 0)
    loadingBar.style.width = `${pct}%`
    loadingPct.textContent = data.status === 'loading' ? '…' : `${pct}%`
  } else if (data.status === 'ready' || data.status === 'error') {
    setState('')
    loadingBar.style.width = '0%'
    loadingPct.textContent = '0%'
  }
}

// ── Waveform ──────────────────────────────────────────────────────────────────

function drawWaveform() {
  if (!analyser) return

  const bufLen = analyser.frequencyBinCount
  const data   = new Uint8Array(bufLen)
  analyser.getByteFrequencyData(data)

  ctx.clearRect(0, 0, canvas.width, canvas.height)

  const bars    = 28
  const barW    = 4
  const gap     = 2.5
  const totalW  = bars * (barW + gap)
  const offsetX = (canvas.width - totalW) / 2
  const maxH    = canvas.height - 4

  const grad = ctx.createLinearGradient(0, 0, canvas.width, 0)
  grad.addColorStop(0,   '#82e8bb')
  grad.addColorStop(0.5, '#ceffe5')
  grad.addColorStop(1,   '#82e8bb')
  ctx.fillStyle = grad

  for (let i = 0; i < bars; i++) {
    // Sample from the low frequency range (voice ~80-3000 Hz)
    const sampleIdx = Math.floor((i / bars) * (bufLen * 0.4))
    const norm      = data[sampleIdx] / 255
    const h         = Math.max(3, norm * maxH)
    const x         = offsetX + i * (barW + gap)
    const y         = (canvas.height - h) / 2

    ctx.beginPath()
    ctx.roundRect(x, y, barW, h, 2)
    ctx.fill()
  }

  animFrameId = requestAnimationFrame(drawWaveform)
}

// ── Timer ─────────────────────────────────────────────────────────────────────

function startTimer() {
  startTime = Date.now()
  timerInterval = setInterval(() => {
    const s = Math.floor((Date.now() - startTime) / 1000)
    const m = Math.floor(s / 60)
    timerEl.textContent = `${m}:${String(s % 60).padStart(2, '0')}`
  }, 500)
}

function stopTimer() {
  if (timerInterval) clearInterval(timerInterval)
  timerEl.textContent = '0:00'
}

// ── Recording ─────────────────────────────────────────────────────────────────

// Release the mic and the audio graph of a recording.
function teardown(r) {
  if (r.node) {
    r.node.port.close()
    r.node.onprocessorerror = null
    try { r.node.disconnect() } catch { /* already disconnected */ }
    r.node = null
  }
  if (r.stream) {
    r.stream.getTracks().forEach((t) => {
      t.onended = null
      try { t.stop() } catch { /* already stopped */ }
    })
  }
  // Close the AudioContext - browsers cap the number of open contexts (~6),
  // otherwise new AudioContext() fails after a few recordings.
  if (r.ctx) { r.ctx.close().catch(() => {}); r.ctx = null }
}

function resetRecordingUi() {
  stopTimer()
  if (animFrameId !== null) cancelAnimationFrame(animFrameId)
  animFrameId = null
  analyser = null
  ctx.clearRect(0, 0, canvas.width, canvas.height)
}

// Tear the recording down and report the failure to the main process, which
// drops its session, resets tray/toggle state and informs the user. Used by
// every error path so the pill can never stay stuck in a recording state.
function failRecording(r, message) {
  if (r.failed) return
  r.failed = true
  r.stopped = true
  teardown(r)
  if (rec === r) rec = null
  // Only reset the pill if no newer recording took it over meanwhile.
  if (rec === null) {
    resetRecordingUi()
    setState('')
  }
  window.whisper.recordingFailed(r.id, message)
}

async function startRecording({ id, native, microphone, testAudio }) {
  // Main never starts twice without a stop, but if it did, don't leak the mic.
  if (rec) stopRecording()

  /** @type {Recording} */
  const r = {
    id, stream: null, ctx: null, node: null, total: 0, drained: null,
    capture: new window.ShowCapture.Capture(native), stopped: false, failed: false,
  }
  rec = r
  liveTextEl.textContent = ''
  setState('starting')

  try {
    if (!testAudio) {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true,
          deviceId: microphone ? { exact: microphone } : undefined },
      })
      // Stop may arrive while the user is still granting permission.
      if (r.stopped) {
        stream.getTracks().forEach(t => t.stop())
        return
      }
      r.stream = stream
      stream.getTracks().forEach(t => { t.onended = () => failRecording(r, 'Microphone disconnected') })
    }
    // A microphone tap needs no playback device.
    const options = { sampleRate: 16000, sinkId: { type: /** @type {const} */ ('none') } }
    const graph = r.ctx = new AudioContext(options)
    await graph.audioWorklet.addModule('pcm-worklet.js')
    if (r.stopped) return
    if (testAudio) {
      // Inject a temporary MediaStream just like the one getUserMedia
      // returns, without depending on a physical input or output device.
      const source = graph.createBufferSource()
      source.buffer = await graph.decodeAudioData(testAudio.slice().buffer)
      if (r.stopped) return
      const input = graph.createMediaStreamDestination()
      source.connect(input)
      r.stream = input.stream
      source.start(graph.currentTime + 0.1)
    }
    const source = graph.createMediaStreamSource(/** @type {MediaStream} */ (r.stream))
    analyser = graph.createAnalyser()
    analyser.fftSize = 512
    source.connect(analyser)
    const node = r.node = new AudioWorkletNode(graph, 'showhisper-pcm', {
      channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1],
    })
    node.onprocessorerror = () => failRecording(r, 'Audio processor failed')
    node.port.onmessage = ({ data }) => {
      if (!data) { r.drained?.(); return }
      r.total += data.length
      const part = r.capture.push(data)
      if (part?.pcm.length && !(r.stopped && part.preview)) {
        window.whisper.sendChunk(r.id, part.pcm, false, part.preview)
      }
    }
    source.connect(node)
    node.connect(graph.destination)
    await graph.resume()
    if (r.stopped) return
  } catch (err) {
    console.error('[overlay] Audio setup failed:', err)
    if (!r.stopped) failRecording(r, err instanceof Error ? err.message : String(err))
    return
  }

  setState('recording')
  startTimer()
  drawWaveform()
}

// Allow the device tail to arrive, then explicitly flush the last partial
// worklet block. A suspended device cannot hold the session open indefinitely.
async function stopRecording(cancel = false) {
  const r = rec
  if (!r) return
  rec = null
  r.stopped = true
  resetRecordingUi()
  setState(cancel ? '' : 'transcribing')
  if (cancel) { teardown(r); return }

  if (r.node) {
    await new Promise(resolve => setTimeout(resolve, 120))
    if (r.failed) return
    await new Promise(resolve => {
      const timer = setTimeout(() => resolve(undefined), 250)
      r.drained = () => { clearTimeout(timer); resolve(undefined) }
      r.node?.port.postMessage('flush')
    })
    if (r.failed) return
    if (!r.total) { failRecording(r, 'No audio data recorded'); return }
  }
  teardown(r)
  window.whisper.sendChunk(r.id, r.capture.finish(), true)
}

// ── IPC Events ────────────────────────────────────────────────────────────────

document.getElementById('discard')?.addEventListener('click', () => { if (rec) window.whisper.control(rec.id, true) })
document.getElementById('finish')?.addEventListener('click', () => { if (rec) window.whisper.control(rec.id, false) })
window.whisper.onStartRecording(config => startRecording(config))
window.whisper.onStopRecording(cancel => stopRecording(cancel))
window.whisper.onTranscribing(()   => setState('transcribing'))
window.whisper.onLiveText((text)   => {
  // The pill line can't grow - show the tail of the transcript so the newest
  // words are the ones visible.
  liveTextEl.textContent = text
  liveTextEl.scrollLeft = liveTextEl.scrollWidth
})
window.whisper.onSummarizing((mode) => {
  // The AI hotkey does more than summarize (see 'aiMode') - name the action.
  const label = /** @type {HTMLElement} */ (document.getElementById('ai-label'))
  label.dataset.i18n = mode ? `overlay.ai.${mode}` : 'overlay.summarizing'
  label.textContent = window.i18n.t(uiLang, label.dataset.i18n)
  setState('summarizing')
})
window.whisper.onDone(result => {
  const label = document.getElementById('result-label')
  if (label) label.textContent = window.i18n.t(uiLang, `overlay.${result}`)
  setState(result === 'failed' || result === 'empty' ? 'notice' : 'done')
})
window.whisper.onModelLoading(handleModelLoading)

// Tells the main process that we're actually listening now. Without this,
// early model-loading events (app start, before this page has finished
// loading) would be lost - Electron doesn't buffer; a renderer that isn't
// listening yet drops the message entirely.
window.whisper.overlayReady()

// ── i18n ──────────────────────────────────────────────────────────────────────
/** @type {Language} */
let uiLang = 'german'
function applyI18n(lang) {
  uiLang = lang
  for (const id of ['discard', 'finish']) {
    const button = document.getElementById(id)
    if (button) button.title = button.ariaLabel = window.i18n.t(lang, 'overlay.' + id)
  }
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const htmlEl = /** @type {HTMLElement} */ (el)
    htmlEl.textContent = window.i18n.t(lang, htmlEl.dataset.i18n ?? '')
  })
}
window.whisper.getLanguage().then(applyI18n)
window.whisper.onLanguageChanged(applyI18n)
