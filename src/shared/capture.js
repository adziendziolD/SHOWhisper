// AudioWorklet provides continuous 16 kHz mono. Previews never consume
// samples: the final pass gets the whole phrase including its punctuation.
;(function () {
  const RATE = 16000
  const FIRST_PREVIEW = 2.4 * RATE
  const MAX_SAMPLES = 26 * RATE
  const audio = typeof module !== 'undefined' && module.exports ? require('./audio') : globalThis.ShowAudio

  class Capture {
    /** @type {Float32Array[]} */
    blocks = []
    rate = RATE
    pendingLen = 0
    silentRun = 0
    nextPreview = FIRST_PREVIEW

    constructor(native) { this.native = native }

    /** @param {Float32Array} data */
    push(data) {
      this.blocks.push(data)
      this.pendingLen += data.length
      this.silentRun = audio.blockPeak(data) > audio.TRIM_PEAK_FLOOR ? 0 : this.silentRun + data.length
      if (!this.native) {
        return audio.shouldCut(this) ? { pcm: this.finish(), preview: false } : null
      }

      // Preserve context across normal hesitations. At the hard limit pick
      // the quietest ~100 ms in the last few seconds, even in a noisy room.
      if (this.pendingLen >= MAX_SAMPLES) {
        const samples = this.finish()
        const cut = audio.quietCut(samples, RATE, 4)
        this.blocks.push(samples.slice(cut))
        this.pendingLen = samples.length - cut
        return { pcm: samples.subarray(0, cut), preview: false }
      }
      if (this.pendingLen >= 7 * RATE && this.silentRun >= 0.6 * RATE) {
        return { pcm: this.finish(), preview: false }
      }
      if (this.pendingLen >= this.nextPreview && this.silentRun < 0.5 * RATE) {
        this.nextPreview = this.pendingLen + 3.2 * RATE
        return { pcm: audio.concat(this.blocks), preview: true }
      }
      return null
    }

    /** @returns {Float32Array} */
    finish() {
      const samples = audio.concat(this.blocks)
      this.blocks = []
      this.pendingLen = this.silentRun = 0
      this.nextPreview = FIRST_PREVIEW
      // Silero runs in the native engine. Never drop quiet speech based
      // on amplitude before the detector has a chance to hear it.
      if (this.native) return samples
      const voiced = audio.trimSilence(samples, RATE)
      return audio.isSilent(voiced) ? new Float32Array(0) : voiced
    }
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { Capture }
  else globalThis.ShowCapture = { Capture }
})()
