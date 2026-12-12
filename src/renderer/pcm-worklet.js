// Runs on the audio thread, independently of window repaint and JS layout.
// The output is left silent. Transfer ~32 ms at a time to the renderer.
class PcmCapture extends AudioWorkletProcessor {
  buffer = new Float32Array(512)
  used = 0
  finished = false

  constructor() {
    super()
    this.port.onmessage = () => {
      if (this.finished) return
      this.finished = true
      if (this.used) this.port.postMessage(this.buffer.slice(0, this.used))
      this.port.postMessage(null)
    }
  }

  process(inputs) {
    if (this.finished) return false
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (let i = 0; i < channel.length; i++) {
      this.buffer[this.used++] = channel[i]
      if (this.used === this.buffer.length) {
        this.port.postMessage(this.buffer, [this.buffer.buffer])
        this.buffer = new Float32Array(512)
        this.used = 0
      }
    }
    return true
  }
}

registerProcessor('showhisper-pcm', PcmCapture)
