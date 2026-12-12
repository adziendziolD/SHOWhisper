// The original model IDs refer to Xenova's ONNX exports. Keep those IDs stable
// for existing profiles, and give the new Metal models a separate cache tree.
const DEFAULT_LLM_URI = 'hf:unsloth/Qwen3-4B-Instruct-2507-GGUF:Q4_K_M'
const nativeModels = {
  'large-v3': {
    label: 'Whisper Large v3 · 3.1 GB',
    bytes: 3095033483,
    sha256: '64d182b440b98d5203c4f9bd541544d84c605196c4f7b845dfa11fb23594d1e2',
  },
  'large-v3-turbo': {
    label: 'Whisper Large v3 Turbo · 1.6 GB',
    bytes: 1624555275,
    sha256: '1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69',
  },
}
// ONNX can cache several precision variants for one model. Display the
// measured disk usage in the cache manager instead of an FP16 estimate.
const legacyLabels = {
  tiny: 'Tiny · ONNX', base: 'Base · ONNX', small: 'Small · ONNX',
  medium: 'Medium · ONNX', large: 'Large v1 · ONNX',
}

function isNativeModel(id) {
  return typeof id === 'string' && Object.hasOwn(nativeModels, id)
}

function modelCatalog(platform, arch, ram) {
  const apple = platform === 'darwin' && arch === 'arm64'
  const nativeLabels = apple ? Object.fromEntries(Object.entries(nativeModels).map(([id, m]) => [id, m.label])) : {}
  const labels = { ...nativeLabels, ...legacyLabels }
  const recommended = apple ? (ram >= 16 * 1024 ** 3 ? 'large-v3' : 'large-v3-turbo') : 'small'
  return { labels, models: Object.keys(labels), recommended }
}

module.exports = { DEFAULT_LLM_URI, nativeModels, isNativeModel, modelCatalog }
