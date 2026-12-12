// Fetch weights only. No user text, audio or credentials are part of the URL.
// A partial file is resumable, but only a verified file becomes a model.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { pipeline } = require('node:stream/promises')
const { isNativeModel, nativeModels } = require('../shared/models')

const revision = '5359861c739e955e79d9a303bcbc70fb988958b1'

function modelPath(cache, id) {
  if (!isNativeModel(id)) throw new Error('Unknown native model')
  return path.join(cache, 'ggml', `whisper-${id}`, `ggml-${id}.bin`)
}

function isDownloaded(cache, id) {
  return fs.statSync(modelPath(cache, id), { throwIfNoEntry: false })?.size === nativeModels[id].bytes
}

/**
 * @param {string} dest
 * @param {{url:string, bytes:number, sha256:string}} spec
 * @param {(pct:number) => void} report
 * @param {AbortSignal} [signal]
 */
async function downloadVerified(dest, { url, bytes, sha256 }, report, signal) {
  const partial = dest + '.partial'
  await fs.promises.mkdir(path.dirname(dest), { recursive: true })
  let offset = fs.statSync(partial, { throwIfNoEntry: false })?.size || 0
  if (offset > bytes) offset = 0
  let last = -1
  const progress = (n) => {
    const pct = Math.min(99, Math.floor(100 * n / bytes))
    if (pct !== last) { last = pct; report(pct) }
  }
  if (offset < bytes) {
    const headers = offset ? { Range: `bytes=${offset}-` } : undefined
    const response = await fetch(url, { signal, headers })
    if (response.status === 200) offset = 0
    else if (response.status !== 206 || response.headers.get('content-range') !== `bytes ${offset}-${bytes - 1}/${bytes}`) {
      await response.body?.cancel()
      throw new Error(`Model download failed (HTTP ${response.status})`)
    }
    const body = response.body
    if (!body) throw new Error('Empty model download')
    progress(offset)
    await pipeline(async function * () {
      for await (const chunk of body) {
        offset += chunk.byteLength
        if (offset > bytes) throw new Error('Model exceeds expected size')
        progress(offset)
        yield chunk
      }
    }, fs.createWriteStream(partial, { flags: offset ? 'a' : 'w', mode: 0o600 }), { signal })
    if (offset !== bytes) throw new Error('Incomplete model download')
  }

  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream(partial, { signal })) hash.update(chunk)
  signal?.throwIfAborted()
  if (hash.digest('hex') !== sha256) {
    await fs.promises.unlink(partial)
    throw new Error('Model checksum mismatch')
  }
  await fs.promises.rename(partial, dest)
  report(100)
}

async function ensureModel(cache, id, progress, signal = /** @type {AbortSignal | undefined} */ (undefined)) {
  const dest = modelPath(cache, id)
  if (!isDownloaded(cache, id)) {
    const url = `https://huggingface.co/ggerganov/whisper.cpp/resolve/${revision}/${path.basename(dest)}`
    await downloadVerified(dest, { url, ...nativeModels[id] }, progress, signal)
  }
  return dest
}

module.exports = { ensureModel, downloadVerified, isDownloaded, modelPath }
