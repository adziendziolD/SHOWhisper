const { contextBridge, ipcRenderer } = require('electron')

// Renderer is sandboxed (can't require local files), so fetch the translation
// dictionary synchronously at preload time and expose a small t() that mirrors
// i18n.js. See main.js 'i18n-sync'.
const translations = ipcRenderer.sendSync('i18n-sync')
function t(lang, key, vars) {
  const dict = translations[lang] || translations.german
  let str = dict[key] || translations.german[key] || key
  if (vars) for (const n of Object.keys(vars)) str = str.split('{' + n + '}').join(vars[n])
  return str
}

contextBridge.exposeInMainWorld('i18n', { t })

contextBridge.exposeInMainWorld('whisper', {
  onStartRecording: (cb) => ipcRenderer.on('start-recording', (_e, config) => cb(config)),
  onStopRecording:  (cb) => ipcRenderer.on('stop-recording', (_e, cancel) => cb(cancel)),
  onTranscribing:   (cb) => ipcRenderer.on('transcribing', () => cb()),
  onSummarizing:    (cb) => ipcRenderer.on('summarizing', (_e, mode) => cb(mode)),
  onDone:           (cb) => ipcRenderer.on('done', (_e, result) => cb(result)),
  onModelLoading:   (cb) => ipcRenderer.on('model-loading', (_e, data) => cb(data)),
  control:          (id, cancel) => ipcRenderer.send('recording-control', { id, cancel }),
  sendChunk:        (id, pcm, final, preview = false) => ipcRenderer.send('dictation-chunk', { id, pcm, final, preview }),
  onLiveText:       (cb) => ipcRenderer.on('live-text', (_e, text) => cb(text)),
  recordingFailed:  (id, message) => ipcRenderer.send('recording-failed', { id, message }),
  overlayReady:     () => ipcRenderer.send('overlay-ready'),
  getLanguage:       () => ipcRenderer.invoke('get-language'),
  onLanguageChanged: (cb) => ipcRenderer.on('language-changed', (_e, lang) => cb(lang)),
})
