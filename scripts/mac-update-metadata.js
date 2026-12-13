// Signing and stapling both change the DMG. Generate metadata only from the final bytes.
const fs = require('node:fs')
const path = require('node:path')
const { buildBlockMap } = require('app-builder-lib/out/targets/blockmap/blockmap.js')
const { dump } = require('js-yaml')
const { version } = require('../package.json')

async function generate(dir) {
  const name = 'SHOWhisper-' + version + '-mac-arm64.dmg'
  const dmg = path.join(dir, name)
  const { size, sha512 } = await buildBlockMap(dmg, 'gzip', dmg + '.blockmap')
  fs.writeFileSync(path.join(dir, 'latest-mac.yml'), dump({
    version, files: [{ url: name, sha512, size }], path: name, sha512, releaseDate: new Date().toISOString(),
  }, { lineWidth: -1 }))
}

generate(process.argv[2] || 'signed').catch(error => {
  console.error(error)
  process.exitCode = 1
})
