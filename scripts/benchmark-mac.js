// Local, reproducible dictation-quality check against the German FLEURS set.
// Supply the directory containing test.tsv and test/*.wav. No downloads,
// transcript logging, hotkeys or changes to the active profile.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const resources = process.env.APP && path.resolve(path.dirname(process.env.APP), '../Resources')
const root = resources ? path.join(resources, 'app') : path.resolve(__dirname, '..')
const engineDir = resources ? path.join(resources, 'engine') : path.join(root, 'build/engine/bundle')
const { NativeWhisper } = require(path.join(root, 'src/main/native-whisper'))
const { isDownloaded, modelPath } = require(path.join(root, 'src/main/model-download'))
const ffmpeg = require(path.join(root, 'node_modules/ffmpeg-static'))
const cache = path.join(os.homedir(), 'Library/Application Support/SHOWhisper/model-cache')

function words(text) {
  return text.toLocaleLowerCase('de-DE').normalize('NFC').replaceAll('ß', 'ss').match(/[\p{L}\p{N}]+/gu) || []
}

// Levenshtein distance on words. Compute each clip separately so errors
// in one utterance cannot shift the alignment of the next one.
function errors(reference, recognized) {
  let prev = Array.from({ length: recognized.length + 1 }, (_, i) => i)
  for (let i = 0; i < reference.length; i++) {
    const row = [i + 1]
    for (let j = 0; j < recognized.length; j++) {
      const match = reference[i] === recognized[j]
      row.push(Math.min(prev[j + 1] + 1, row[j] + 1, prev[j] + (match ? 0 : 1)))
    }
    prev = row
  }
  return prev[recognized.length]
}

function * recordings(dir) {
  const tsv = fs.readFileSync(path.join(dir, 'test.tsv'), 'utf8')
  const refs = new Map(tsv.split(/\r?\n/).map(line => line.split('\t')).map(row => [row[1], row[2]]))
  const audio = path.join(dir, 'test')
  for (const name of fs.readdirSync(audio).sort()) {
    if (!/^\d+\.wav$/.test(name) || !refs.has(name)) continue
    const bytes = execFileSync(ffmpeg, ['-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe',
      '-i', path.join(audio, name), '-t', '27', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'],
    { maxBuffer: 2 * 1024 ** 2 })
    if (!bytes.length || bytes.length > 26 * 16000 * 4) continue
    yield { reference: words(refs.get(name)), pcm: new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)) }
  }
}

async function main() {
  const dir = process.argv[2]
  if (!dir) throw new Error('Usage: node scripts/benchmark-mac.js <FLEURS de_de directory>')
  const model = process.env.MODEL || 'large-v3'
  if (!isDownloaded(cache, model)) throw new Error('Load ' + model + ' in SHOWhisper first')
  const engine = new NativeWhisper(engineDir, modelPath(cache, model), true)
  let clips = 0, audioSeconds = 0, recognitionMs = 0, edits = 0, wordCount = 0
  try {
    await engine.start()
    for (const { reference, pcm } of recordings(dir)) {
      const start = performance.now()
      const result = await engine.recognize(pcm, { language: 'german' })
      recognitionMs += performance.now() - start
      edits += errors(reference, words(result.text))
      wordCount += reference.length
      audioSeconds += pcm.length / 16000
      if (++clips === 32) break
    }
    if (!wordCount) throw new Error('No matching German test recordings')
    console.log({ model, device: engine.device, clips, audioSeconds: +audioSeconds.toFixed(2),
      recognitionSeconds: +(recognitionMs / 1000).toFixed(2), wordCount, edits, wer: (100 * edits / wordCount).toFixed(2) + '%' })
  } finally {
    engine.dispose()
  }
}

main().catch(err => { console.error(err); process.exitCode = 1 })
