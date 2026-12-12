const { test } = require('node:test')
const assert = require('node:assert/strict')
const { Capture } = require('../src/shared/capture')
const { concat } = require('../src/shared/audio')
const { pcmWindows, durationMs } = require('../src/main/media')
const { formatSubtitles } = require('../src/shared/subtitles')

const rate = 16000
const block = (seconds, value = 0.1) => new Float32Array(seconds * rate).fill(value)

test('live previews include earlier context without consuming the final audio', () => {
  const capture = new Capture(true)
  const speech = [block(2), block(0.4, 0.2), block(3.2, 0.3)]
  assert.equal(capture.push(speech[0]), null)
  assert.deepEqual(capture.push(speech[1]), { preview: true, pcm: concat(speech.slice(0, 2)) })
  assert.deepEqual(capture.push(speech[2]), { preview: true, pcm: concat(speech) })
  assert.deepEqual(capture.finish(), concat(speech))
  assert.equal(capture.finish().length, 0)
})

test('normal hesitations preserve context and a longer pause commits exactly once', () => {
  const capture = new Capture(true)
  capture.push(block(4))
  assert.equal(capture.push(block(0.7, 0)), null)
  capture.push(block(2))
  const result = capture.push(block(0.6, 0))
  assert.equal(result?.preview, false)
  assert.equal(result?.pcm.length, 7.3 * rate)
  assert.equal(capture.push(block(1)), null)
  assert.equal(capture.finish().length, rate)
})

test('continuous dictation splits in the quiet interval and carries the tail over', () => {
  const capture = new Capture(true)
  const pcm = block(26)
  pcm.fill(0, 24 * rate, 24.1 * rate)
  const first = capture.push(pcm)
  assert.ok(first && !first.preview)
  assert.equal(first.pcm.length, 24.05 * rate)
  assert.deepEqual(concat([first.pcm, capture.finish()]), pcm)
})

test('only the legacy path gates quiet samples before recognition', () => {
  const quiet = block(1, 0.001)
  for (const native of [true, false]) {
    const capture = new Capture(native)
    capture.push(quiet)
    assert.equal(capture.finish().length, native ? rate : 0)
  }
})

test('streamed file windows preserve floats across arbitrary byte splits and many cuts', async () => {
  const pcm = block(3.75)
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.sin(i / 23)
  const bytes = Buffer.from(pcm.buffer)
  const pieces = [bytes.subarray(0, 1), bytes.subarray(1, 41987), bytes.subarray(41987)]
  const windows = []
  for await (const part of pcmWindows(pieces, 1)) windows.push(part)
  assert.ok(windows.length >= 4)
  assert.ok(windows.every(part => part.length <= rate && part.length > 0))
  assert.deepEqual(concat(windows), pcm)
})

test('truncated PCM is an error, missing file duration is allowed', async () => {
  await assert.rejects(pcmWindows([Buffer.alloc(7)]).next(), /Incomplete audio sample/)
  assert.equal(durationMs('Duration: 01:02:03.45, start: 0.000'), 3723450)
  assert.equal(durationMs('Duration: N/A'), 0)
})

test('SRT and WebVTT keep hours, escape cue text and correct overlapping timestamps', () => {
  const cues = [
    { start: 3599999, end: 3600042.3, text: ' A  &\nB ' },
    { start: 0, end: 1, text: '  ' },
    { start: NaN, end: 1, text: 'invalid' },
    { start: 3600000, end: 3600042, text: '<Test>' },
  ]
  assert.equal(formatSubtitles(cues, 'srt'),
    '1\n00:59:59,999 --> 01:00:00,042\nA &amp; B\n\n2\n01:00:00,042 --> 01:00:00,043\n&lt;Test&gt;\n')
  assert.equal(formatSubtitles(cues, 'vtt'),
    'WEBVTT\n\n00:59:59.999 --> 01:00:00.042\nA &amp; B\n\n01:00:00.042 --> 01:00:00.043\n&lt;Test&gt;\n')
})

test('an exact file window reaches the decoder in one piece', async () => {
  const pcm = block(1)
  const windows = []
  for await (const part of pcmWindows([Buffer.from(pcm.buffer)], 1)) windows.push(part)
  assert.deepEqual(windows, [pcm])
})

test('worklet sends its final partial block just once and stops accepting samples', () => {
  const vm = require('node:vm')
  const fs = require('node:fs')
  const source = fs.readFileSync(require.resolve('../src/renderer/pcm-worklet'), 'utf8')
  const messages = []
  const processor = vm.runInNewContext(source, {
    Float32Array,
    AudioWorkletProcessor: class { port = { postMessage: value => messages.push(value) } },
    registerProcessor: (name, Processor) => {
      assert.equal(name, 'showhisper-pcm')
      return new Processor()
    },
  })
  const pcm = block(0.04)
  assert.equal(processor.process([[pcm]]), true)
  processor.port.onmessage()
  processor.port.onmessage()
  assert.equal(processor.process([[pcm]]), false)
  assert.deepEqual(messages, [pcm.slice(0, 512), pcm.slice(512), null])
})
