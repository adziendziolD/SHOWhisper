function stamp(ms, format) {
  const pad = (n, width = 2) => String(n).padStart(width, '0')
  const h = Math.floor(ms / 3600000)
  const m = Math.floor(ms / 60000) % 60
  const s = Math.floor(ms / 1000) % 60
  return `${pad(h)}:${pad(m)}:${pad(s)}${format === 'srt' ? ',' : '.'}${pad(ms % 1000, 3)}`
}

// Whisper timestamps can overlap by a few frames. Keep cues monotonic and
// skip empty segments without introducing gaps in SRT numbering.
function formatSubtitles(segments, format) {
  let prev = 0
  const cues = []
  for (const segment of segments) {
    const text = segment.text.replace(/\s+/gu, ' ').trim()
    if (!text || !Number.isFinite(segment.start) || !Number.isFinite(segment.end)) continue
    const start = Math.max(prev, Math.round(segment.start))
    const end = Math.max(start + 1, Math.round(segment.end))
    const times = `${stamp(start, format)} --> ${stamp(end, format)}`
    const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    cues.push(`${format === 'srt' ? cues.length + 1 + '\n' : ''}${times}\n${escaped}`)
    prev = end
  }
  return (format === 'vtt' ? 'WEBVTT\n\n' : '') + cues.join('\n\n') + '\n'
}

module.exports = { formatSubtitles }
