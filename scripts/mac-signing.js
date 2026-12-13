// Run on a clean macOS runner. Never require dependencies from the app being signed.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')

const team = '469A69PUN7'
const requirement = 'anchor apple generic and certificate leaf[subject.OU] = "' + team +
  '" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists'

function developerIdentity(list) {
  const identities = list.split('\n').map(line =>
    line.match(/^\s*\d+\)\s+([A-Fa-f0-9]{40})\s+"Developer ID Application: [^"]+ \(469A69PUN7\)"\s*$/)
  ).filter(Boolean)
  if (identities.length !== 1) throw new Error('Expected one valid SCALARA Developer ID Application with its private key')
  return identities[0][1]
}

// Mach-O binaries, including universal builds, may be extensionless or named .so, .node, etc.
const magic = new Set([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe, 0xcafebabf, 0xbebafeca, 0xbfbafeca])
function isMachO(file) {
  const fd = fs.openSync(file, 'r')
  const header = Buffer.alloc(4)
  try {
    return fs.readSync(fd, header, 0, 4, 0) === 4 && magic.has(header.readUInt32BE())
  } finally {
    fs.closeSync(fd)
  }
}

function signingOrder(app) {
  if (fs.lstatSync(app).isSymbolicLink()) throw new Error('Unexpected app symlink')
  const root = fs.realpathSync(app)
  const targets = []
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        if (!fs.realpathSync(file).startsWith(root + path.sep)) throw new Error('Link escapes app: ' + file)
      } else if (entry.isDirectory()) {
        visit(file)
      } else if (entry.isFile() && isMachO(file)) {
        // The bundle signature covers its main executable.
        if (!/\/([^/]+)\.app\/Contents\/MacOS\/\1$/.test(file) &&
            !/\/([^/]+)\.framework\/Versions\/[^/]+\/\1$/.test(file)) targets.push(file)
      }
    }
    if (/\.(app|framework|xpc)$/.test(dir)) targets.push(dir)
  }
  visit(root)
  if (targets.at(-1) !== root) throw new Error('Expected a macOS application bundle')
  return targets
}

function signApp(app, args) {
  for (const file of signingOrder(app)) {
    const entitlements = file.endsWith('.app') || file.endsWith('/Resources/node/node')
      ? ['--entitlements', path.join(__dirname, 'mac-entitlements.plist')] : []
    execFileSync('/usr/bin/codesign', ['--force', '--options', 'runtime', ...args, ...entitlements, file])
  }
}

function verify(file) {
  const dmg = file.endsWith('.dmg')
  const id = 'com.showhisper.app' + (dmg ? '.dmg' : '')
  const targets = dmg ? [file] : signingOrder(file)
  for (const target of targets) {
    const last = target === targets.at(-1)
    const rule = requirement + (last ? ' and identifier "' + id + '"' : '')
    execFileSync('/usr/bin/codesign', ['--verify', '--strict', ...(last && !dmg ? ['--deep'] : []), '-R=' + rule, target])
    const info = spawnSync('/usr/bin/codesign', ['--display', '--verbose=4', target], { encoding: 'utf8' })
    if (info.status !== 0 || !/^Timestamp=./m.test(info.stderr) || (!dmg && !/^CodeDirectory .*flags=.*\bruntime\b/m.test(info.stderr))) {
      throw new Error('Missing secure timestamp or hardened runtime: ' + target)
    }
  }
  console.log('Verified SCALARA Developer ID for ' + targets.length + ' signing targets in ' + path.basename(file))
}

if (require.main === module) {
  const [, , action, file, keychain] = process.argv
  if (action === 'verify') {
    verify(file)
  } else if (action === 'sign' && keychain) {
    const list = execFileSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning', keychain], { encoding: 'utf8' })
    const args = ['--keychain', keychain, '--sign', developerIdentity(list), '--timestamp']
    if (file.endsWith('.app')) signApp(file, args)
    else if (file.endsWith('.dmg')) execFileSync('/usr/bin/codesign', ['--force', ...args, '--identifier', 'com.showhisper.app.dmg', file])
    else throw new Error('Expected app or disk image')
    verify(file)
  } else {
    throw new Error('Usage: node scripts/mac-signing.js sign <app|dmg> <keychain> | verify <app|dmg>')
  }
}

module.exports = { developerIdentity, signingOrder, signApp }
