const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { isNativeModel, modelCatalog } = require('../src/shared/models')
const { modelPath, downloadVerified } = require('../src/main/model-download')

test('recommendation uses physical memory only on Apple Silicon and keeps old models', () => {
  const mac = modelCatalog('darwin', 'arm64', 16 * 1024 ** 3)
  assert.equal(mac.recommended, 'large-v3')
  assert.ok(mac.models.includes('large'))
  assert.equal(modelCatalog('darwin', 'arm64', 8 * 1024 ** 3).recommended, 'large-v3-turbo')
  for (const [platform, arch] of [['darwin', 'x64'], ['win32', 'x64'], ['linux', 'arm64']]) {
    const other = modelCatalog(platform, arch, 32 * 1024 ** 3)
    assert.equal(other.recommended, 'small')
    assert.ok(!other.models.some(isNativeModel))
  }
})

test('only allowlisted native ids can become file paths', () => {
  for (const name of ['large', '../../x', '__proto__', 'constructor', null]) {
    assert.equal(isNativeModel(name), false)
    assert.throws(() => modelPath('cache', name), /Unknown native model/)
  }
})

const spec = { url: 'https://models.invalid/data', bytes: 6, sha256: createHash('sha256').update('123456').digest('hex') }
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'showhisper-model-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return path.join(dir, 'weights')
}

test('resume verifies the full model before reporting 100 percent', async t => {
  const dest = fixture(t)
  fs.writeFileSync(dest + '.partial', '123')
  t.mock.method(globalThis, 'fetch', async (_url, { headers }) => {
    assert.equal(headers.Range, 'bytes=3-')
    return new globalThis.Response('456', { status: 206, headers: { 'Content-Range': 'bytes 3-5/6' } })
  })
  const updates = []
  await downloadVerified(dest, spec, pct => {
    if (pct === 100) assert.equal(fs.readFileSync(dest, 'utf8'), '123456')
    updates.push(pct)
  })
  assert.deepEqual(updates, [50, 99, 100])
  assert.equal(fs.existsSync(dest + '.partial'), false)
})

test('a server ignoring the byte range replaces the partial from the beginning', async t => {
  const dest = fixture(t)
  fs.writeFileSync(dest + '.partial', 'old')
  t.mock.method(globalThis, 'fetch', async () => new globalThis.Response('123456'))
  await downloadVerified(dest, spec, () => {})
  assert.equal(fs.readFileSync(dest, 'utf8'), '123456')
})

test('invalid range preserves the resumable bytes', async t => {
  const dest = fixture(t)
  fs.writeFileSync(dest + '.partial', '12')
  t.mock.method(globalThis, 'fetch', async () =>
    new globalThis.Response('456', { status: 206, headers: { 'Content-Range': 'bytes 3-5/6' } }))
  await assert.rejects(downloadVerified(dest, spec, () => {}), /HTTP 206/)
  assert.equal(fs.readFileSync(dest + '.partial', 'utf8'), '12')
})

test('a corrupt download never overwrites an existing model', async t => {
  const dest = fixture(t)
  fs.writeFileSync(dest, 'working')
  t.mock.method(globalThis, 'fetch', async () => new globalThis.Response('123450'))
  await assert.rejects(downloadVerified(dest, spec, () => {}), /checksum mismatch/)
  assert.equal(fs.readFileSync(dest, 'utf8'), 'working')
  assert.equal(fs.existsSync(dest + '.partial'), false)
})

test('an aborted integrity check leaves a complete partial ready to verify offline', async t => {
  const dest = fixture(t)
  fs.writeFileSync(dest + '.partial', '123456')
  t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected network request'))
  await assert.rejects(downloadVerified(dest, spec, () => {}, AbortSignal.abort()), { name: 'AbortError' })
  assert.equal(fs.existsSync(dest), false)
  await downloadVerified(dest, spec, () => {})
  assert.equal(fs.readFileSync(dest, 'utf8'), '123456')
})
