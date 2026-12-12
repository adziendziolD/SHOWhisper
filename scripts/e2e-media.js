// Apple Silicon integration test. Set APP to the packaged executable to test
// the bundled worker, Node, ffmpeg, native Whisper and Silero together.
const assert = require('node:assert/strict')
const { fork, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { isDownloaded } = require('../src/main/model-download')
const { DEFAULT_LLM_URI } = require('../src/shared/models')
const { formatSubtitles } = require('../src/shared/subtitles')

const resources = process.env.APP && path.resolve(path.dirname(process.env.APP), '../Resources')
const root = resources ? path.join(resources, 'app') : path.resolve(__dirname, '..')
const engineDir = resources ? path.join(resources, 'engine') : path.join(root, 'build/engine/bundle')
const execPath = resources ? path.join(resources, 'node/node') : path.join(root, 'build/node/node')
const home = path.join(os.homedir(), 'Library/Application Support/SHOWhisper')
const cacheDir = path.join(home, 'model-cache')
const llmCacheDir = path.join(home, 'llm-cache')
const model = 'large-v3'
const turbo = 'large-v3-turbo'

function fixtures(dir) {
  const voice = path.join(dir, 'voice.aiff')
  const wav = path.join(dir, 'sample.wav')
  const file = path.join(dir, 'long.m4a')
  const ffmpeg = require('ffmpeg-static')
  execFileSync('say', ['-v', 'Anna', '-o', voice,
    'Guten Morgen. [[slnc 500]] Bitte verschiebe den Termin mit Frau Müller auf Donnerstag um fünfzehn Uhr dreißig. [[slnc 500]] Neuer Absatz. Ich schicke dir den aktuellen Entwurf per E-Mail.'])
  execFileSync(ffmpeg, ['-loglevel', 'error', '-i', voice, '-ar', '48000', '-ac', '1', wav])
  execFileSync(ffmpeg, ['-loglevel', 'error', '-stream_loop', '12', '-i', wav, '-c:a', 'aac', file])
  return { wav, file }
}

async function verify(worker, { wav, file }) {
  worker.send({ type: 'init', cacheDir, llmCacheDir, engineDir, metal: true })
  let seq = 0
  function request(type, params, progress = []) {
    const id = ++seq
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        worker.off('message', reply)
        worker.off('exit', exited)
        clearTimeout(timer)
      }
      const exited = () => { cleanup(); reject(new Error('Worker exited during ' + type)) }
      const reply = msg => {
        if (msg.id !== id) return
        if (msg.type === 'progress') progress.push(msg.pct)
        if (msg.type !== 'result') return
        cleanup()
        if (msg.ok) resolve(msg.value)
        else reject(Object.assign(new Error(msg.error), { cancelled: msg.cancelled }))
      }
      const timer = setTimeout(() => { cleanup(); reject(new Error(type + ' timed out')) }, 180000)
      worker.on('message', reply)
      worker.on('exit', exited)
      worker.send({ id, type, ...params })
    })
  }
  const loaded = await request('load-model', { model })
  assert.equal(loaded.device, 'metal')

  const params = { filePath: file, model, language: 'german' }
  const progress = []
  console.time('Long file')
  const long = await request('transcribe-file', params, progress)
  console.timeEnd('Long file')
  assert.match(long.text, /Müller/)
  assert.ok(long.segments.at(-1).end > 120000)
  assert.match(formatSubtitles(long.segments, 'srt'), /00:02:/)
  assert.match(formatSubtitles(long.segments, 'vtt'), /^WEBVTT/)
  assert.ok(progress.length > 2 && progress.every((v, i) => !i || v >= progress[i - 1]))

  const pending = request('transcribe-file', params)
  const cancel = setTimeout(() => worker.send({ type: 'cancel-file' }), 350)
  try { await assert.rejects(pending, { cancelled: true }) } finally { clearTimeout(cancel) }
  for (const id of [model, turbo, model]) {
    const res = await request('transcribe-file', { model: id, filePath: wav, language: 'auto' })
    assert.equal(res.language, 'german')
    assert.match(res.text, /Müller/)
  }
  const silence = { __f32: Buffer.alloc(16000 * 4 * 3).toString('base64') }
  assert.equal((await request('transcribe', { pcm: silence, language: 'german' })).text, '')
  if (process.env.TEST_LLM === '1') {
    const summary = await request('summarize', {
      llmModelUri: DEFAULT_LLM_URI, language: 'german', mode: 'summarize',
      text: 'Frau Müller kann am Montag nicht zur Besprechung kommen. Sie hat einen Arzttermin. Wir treffen uns deswegen erst am Mittwoch um sechzehn Uhr in Stuttgart.',
    })
    assert.ok(summary.summary?.trim())
  }
  console.log('Media E2E OK')
}

async function main() {
  for (const id of [model, turbo]) assert.ok(isDownloaded(cacheDir, id), 'Load ' + id + ' in SHOWhisper first')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'showhisper-media-'))
  let worker
  try {
    const audio = fixtures(dir)
    worker = fork(path.join(root, 'src/main/whisper-worker.js'), [], { execPath })
    await verify(worker, audio)
  } finally {
    worker?.kill()
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
main().catch(err => { console.error(err); process.exitCode = 1 })
