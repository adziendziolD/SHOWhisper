const { describe, it } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { developerIdentity, signingOrder } = require('../scripts/mac-signing')

const digest = 'A1'.repeat(20)
const identity = '  1) ' + digest + ' "Developer ID Application: SCALARA G.m.b.H. (469A69PUN7)"'

describe('Mac release signature', () => {
  it('uses the exact SHA-1 selector for a single valid SCALARA Developer ID', () => {
    const dev = identity.replace('Developer ID Application', 'Apple Development')
    const foreign = identity.replace('469A69PUN7', 'ANOTHER123')
    assert.equal(developerIdentity([dev, identity, foreign, '3 valid identities found'].join('\n')), digest)
  })

  it('fails closed on missing, development, installer, other-team and ambiguous identities', () => {
    for (const list of [
      '', identity.replace('Developer ID Application', 'Apple Development'),
      identity.replace('Application', 'Installer'), identity.replace('469A69PUN7', 'ANOTHER123'),
      identity + ' (CSSMERR_TP_CERT_EXPIRED)', identity + '\n' + identity,
    ]) assert.throws(() => developerIdentity(list), /Expected one valid SCALARA/)
  })

  it('signs native code inside out, including universal modules and extensionless binaries', t => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-sign-'))
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
    const app = path.join(fs.realpathSync(tmp), 'Test.app')
    const helper = path.join(app, 'Helper.app')
    fs.mkdirSync(helper, { recursive: true })
    const binary = path.join(helper, 'worker')
    const addon = path.join(app, 'native.node')
    fs.writeFileSync(binary, Buffer.from('cffaedfe', 'hex'))
    fs.writeFileSync(addon, Buffer.from('cafebabe', 'hex'))
    fs.writeFileSync(path.join(app, 'linux.node'), Buffer.from('7f454c46', 'hex'))
    fs.writeFileSync(path.join(app, 'data'), 'x')
    const targets = signingOrder(app)
    assert.deepEqual(new Set(targets), new Set([binary, helper, addon, app]))
    assert.ok(targets.indexOf(binary) < targets.indexOf(helper))
    assert.equal(targets.at(-1), app)
  })

  it('refuses symlinks outside the app', { skip: process.platform === 'win32' }, t => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-sign-'))
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
    const app = path.join(tmp, 'Test.app')
    fs.mkdirSync(app)
    fs.symlinkSync(tmp, path.join(app, 'external'))
    assert.throws(() => signingOrder(app), /Link escapes app/)
  })
})
