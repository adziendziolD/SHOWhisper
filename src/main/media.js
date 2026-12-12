const { spawn } = require('node:child_process')
const { quietCut } = require('../shared/audio')

const RATE = 16000
const BLOCK_SECONDS = 120

// Pull from ffmpeg only as fast as Whisper decodes. File duration no longer
// determines the memory footprint. Even a byte-split float must survive.
async function * pcmWindows(stream, seconds = BLOCK_SECONDS) {
  const bytes = Buffer.alloc(seconds * RATE * 4)
  let used = 0
  for await (const chunk of stream) {
    let off = 0
    while (off < chunk.length) {
      // Split only after another byte arrives. An exact window at EOF
      // can be transcribed intact, including its final syllable.
      if (used === bytes.length) {
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, used / 4)
        const cut = quietCut(samples, RATE, Math.min(5, seconds / 4))
        yield samples.slice(0, cut)
        bytes.copyWithin(0, cut * 4)
        used -= cut * 4
      }
      const n = Math.min(chunk.length - off, bytes.length - used)
      chunk.copy(bytes, used, off, off + n)
      used += n
      off += n
    }
  }
  if (used % 4) throw new Error('Incomplete audio sample')
  if (used) yield new Float32Array(bytes.buffer, bytes.byteOffset, used / 4)
}

function durationMs(info) {
  const match = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(info)
  return match ? 1000 * (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) : 0
}

async function transcribeMedia(engine, ffmpeg, filePath, { language, prompt, signal, onProgress }) {
  signal.throwIfAborted()
  const proc = spawn(ffmpeg, ['-nostdin', '-hide_banner', '-nostats', '-protocol_whitelist', 'file,pipe',
    '-i', filePath, '-map', '0:a:0', '-f', 'f32le', '-ac', '1', '-ar', String(RATE), 'pipe:1'])
  let info = ''
  let duration = 0
  proc.stderr.on('data', data => {
    if (duration || info.length >= 65536) return
    info += data.toString()
    duration = durationMs(info)
  })
  let error
  const exit = new Promise(resolve => {
    proc.on('error', err => { error = err })
    proc.on('close', resolve)
  })
  const cancel = () => { proc.kill(); engine.dispose() }
  signal.addEventListener('abort', cancel, { once: true })
  let elapsed = 0
  let last = -1
  const segments = []
  const parts = []
  try {
    for await (const pcm of pcmWindows(proc.stdout)) {
      signal.throwIfAborted()
      const length = pcm.length * 1000 / RATE
      const progress = pct => {
        if (!duration) return
        const n = Math.min(99, Math.floor((elapsed * 100 + pct * length) / duration))
        if (n > last) { last = n; onProgress(n) }
      }
      const res = await engine.recognize(pcm, { language, prompt, file: true, signal, progress })
      signal.throwIfAborted()
      if (language === 'auto' && res.language && res.text) language = res.language
      if (res.text) parts.push(res.text)
      for (const s of res.segments) {
        segments.push({ start: elapsed + s.start, end: elapsed + Math.min(length, s.end), text: s.text.trim() })
      }
      progress(100)
      elapsed += length
    }
    const code = await exit
    signal.throwIfAborted()
    if (error) throw error
    if (code !== 0 || !elapsed) throw new Error('Could not decode audio with ffmpeg')
    return { text: parts.join(' '), language, segments }
  } finally {
    signal.removeEventListener('abort', cancel)
    if (proc.exitCode === null) proc.kill()
  }
}

module.exports = { transcribeMedia, pcmWindows, durationMs }
