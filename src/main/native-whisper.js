// The worker queue ensures a single in-flight request. Keeping the C++ engine
// in a child lets us interrupt a file job and recover from a Metal driver crash.
const { spawn, execFileSync } = require('node:child_process')
const path = require('node:path')
const { createInterface } = require('node:readline')
const { TRANSCRIPTION_LANGUAGES, languageFromCode } = require('../shared/languages')

function enginePaths(dir) {
  return { bin: path.join(dir, 'showhisper-engine'), vad: path.join(dir, 'silero.bin') }
}

function smokeEngine(dir) {
  const { bin, vad } = enginePaths(dir)
  // Cold launches on hosted Apple Silicon runners can exceed 20 seconds.
  // Keep the native check bounded inside the packaged app's overall deadline.
  const { version } = JSON.parse(execFileSync(bin, ['--smoke', vad], { encoding: 'utf8', timeout: 90_000 }))
  if (typeof version !== 'string' || !version) throw new Error('Missing native Whisper version')
  return version
}

class NativeWhisper {
  /** @type {import('node:child_process').ChildProcessWithoutNullStreams | null} */
  child = null
  /** @type {{ resolve: (value: any) => void, reject: (error: Error) => void, progress?: (n: number) => void } | null} */
  pending = null
  device = 'cpu'

  constructor(dir, weights, gpu) {
    this.paths = enginePaths(dir)
    this.weights = weights
    this.gpu = gpu
  }

  /** @param {number} timeout @param {((n: number) => void) | undefined} [progress] */
  waitForResult(timeout, progress) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.dispose(new Error('Whisper timed out')), timeout)
      this.pending = {
        resolve: value => { clearTimeout(timer); resolve(value) },
        reject: err => { clearTimeout(timer); reject(err) },
        progress,
      }
    })
  }

  /** @param {AbortSignal} [signal] */
  async start(signal) {
    signal?.throwIfAborted()
    const cancel = () => this.dispose()
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      await this.launch()
    } catch (err) {
      if (!this.gpu || signal?.aborted) throw err
      console.error('Metal unavailable, retrying on CPU')
      this.gpu = false
      await this.launch()
    } finally {
      signal?.removeEventListener('abort', cancel)
    }
  }

  async launch() {
    const { bin, vad } = this.paths
    const child = spawn(bin, [this.weights, vad, this.gpu ? 'metal' : 'cpu'])
    this.child = child
    const fail = err => { if (this.child === child) this.dispose(err) }
    child.on('error', fail)
    child.on('exit', (code, signal) => fail(new Error(`Whisper exited (${signal ?? code})`)))
    child.stdin.on('error', fail)
    // Keep diagnostic output separate from the protocol. Never forward PCM,
    // prompts, partial transcripts or model debug output to the app log.
    child.stderr.resume()
    const lines = createInterface({ input: child.stdout })
    lines.on('line', line => {
      if (this.child !== child || !this.pending) return
      try {
        const msg = JSON.parse(line)
        if (typeof msg.progress === 'number') { this.pending.progress?.(msg.progress); return }
        const req = this.pending
        this.pending = null
        if (msg.error) req.reject(new Error(msg.error))
        else req.resolve(msg)
      } catch {
        fail(new Error('Invalid response from Whisper'))
      }
    })
    const ready = await this.waitForResult(120000)
    this.device = ready.device
  }

  /**
   * @param {Float32Array} pcm
   * @param {{ language:string, prompt?:string, file?:boolean, signal?:AbortSignal, progress?:(pct:number)=>void }} options
   */
  async recognize(pcm, { language, prompt = '', file = false, signal, progress }) {
    if (this.pending) throw new Error('Whisper is busy')
    if (!this.child) await this.start(signal)
    signal?.throwIfAborted()
    const child = this.child
    if (!child) throw new Error('Whisper unavailable')
    const code = TRANSCRIPTION_LANGUAGES[language] || 'auto'
    const result = this.waitForResult(file ? 1800000 : 120000, progress)
    child.stdin.write(JSON.stringify({ samples: pcm.length, language: code, file, prompt }) + '\n')
    child.stdin.write(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength))
    const res = await result
    return { text: res.text.trim(), language: languageFromCode(res.language), segments: res.segments }
  }

  dispose(err = new Error('Whisper stopped')) {
    this.pending?.reject(err)
    this.pending = null
    this.child?.kill()
    this.child = null
  }
}

module.exports = { NativeWhisper, smokeEngine }
