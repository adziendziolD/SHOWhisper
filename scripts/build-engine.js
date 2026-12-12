// Apple Silicon only. The packaged app needs no compiler, external server or Python.
const { execFileSync } = require('node:child_process')
const os = require('node:os')

if (process.platform === 'darwin' && process.arch === 'arm64') {
  const run = (...args) => execFileSync('cmake', args, { stdio: 'inherit' })
  run('-S', 'native', '-B', 'build/engine', '-DCMAKE_BUILD_TYPE=Release',
    '-DCMAKE_OSX_ARCHITECTURES=arm64', '-DCMAKE_OSX_DEPLOYMENT_TARGET=12.0')
  run('--build', 'build/engine', '--target', 'showhisper-engine', '--parallel', String(Math.min(8, os.availableParallelism())))
}
