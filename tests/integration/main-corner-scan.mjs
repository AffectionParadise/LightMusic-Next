// Run with node --test tests/integration/main-corner-scan.mjs. No desktop access.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyseVideo } from '../helpers/main-corner-video.mjs'
import { edgeBands } from '../helpers/main-corner-scan.mjs'

const w = 315,
  h = 205,
  stride = 512
function surface(right = 0, bottom = 0) {
  const pixels = new Uint8Array(stride * h * 4)
  for (let y = 0; y < h - bottom; y++) {
    for (let x = 0; x < w - right; x++) {
      const pos = (y * stride + x) * 4
      pixels.set([39, 25, 16, 255], pos)
    }
  }
  return pixels
}
test('an opaque dark theme, padded rows, corners and small icons are not an edge', () => {
  const pixels = surface()
  pixels.fill(0, 0, 28 * 4)
  pixels.fill(255, 90 * 4, 108 * 4)
  const bands = edgeBands(pixels, stride, w, h)
  assert.ok(
    bands.every(([white, dark, jump, depth]) => white < 95 && dark === 0 && jump < 95 && depth === 0)
  )
})
test('exposed right and lower strips have independent pixel depths', () => {
  for (const [right, bottom] of [
    [1, 0],
    [0, 7],
    [13, 9],
    [32, 32],
    [80, 92]
  ]) {
    const bands = edgeBands(surface(right, bottom), stride, w, h)
    assert.deepEqual(
      bands.map((b) => b[3]),
      [0, Math.min(64, bottom), 0, Math.min(64, right)]
    )
  }
})
test('a single white line reports contrast without black depth', () => {
  const pixels = surface()
  pixels.fill(255, 0, w * 4)
  assert.deepEqual(edgeBands(pixels, stride, w, h)[0], [100, 0, 100, 0, 0])
})
test('a missing strip on a layered window exposes the contrast board', () => {
  const pixels = surface()
  for (let y = 0; y < h; y++) pixels.set([80, 207, 39, 255], (y * stride + w - 1) * 4)
  assert.deepEqual(edgeBands(pixels, stride, w, h)[3], [0, 0, 100, 0, 100])
})

const normal = [0, 0, 0, 0, 32, 35]
function desktopFrame(ms, opts = {}) {
  const { output = 0, phase = 1, lost = 0, right = 820, sample = normal } = opts
  return [output, phase, ms, lost, -240, 0, right, 720, 0, 0, normal, normal, normal, sample]
}

test('video counts a one-present flash, not the same present or a new gesture twice', () => {
  const event = desktopFrame(50, { sample: [256, 0, 0, 0, 255, 255], lost: 2 })
  const result = analyseVideo(
    [desktopFrame(0), desktopFrame(46), event, event, desktopFrame(54), desktopFrame(57, { phase: 2 })],
    ['idle', 'reverse', 'snap']
  )
  assert.equal(result.frames, 5)
  assert.equal(result.skipped, 2)
  assert.deepEqual(result.phases, { reverse: 4, snap: 1 })
  assert.equal(result.anomalies.filter((e) => e.kind === 'white').length, 1)
})

test('video separates moving edges from a fixed edge exposed during a reversal', () => {
  const sample = [0, 0, 256, 0, 133, 30]
  const frames = [
    desktopFrame(0),
    desktopFrame(50, { sample }),
    desktopFrame(52, { sample, right: 830 }),
    desktopFrame(60, { sample, output: 1 })
  ]
  const result = analyseVideo(frames, ['idle', 'reverse'])
  assert.equal(result.anomalies.length, 1)
  assert.equal(result.anomalies[0].kind, 'exposed')
  assert.equal(result.ambiguous, 2)
})

test('a dark line and a full strip of black are distinguished in the video', () => {
  const frames = [
    desktopFrame(0),
    desktopFrame(45, { sample: [0, 0, 0, 0, 10, 80] }),
    desktopFrame(60, { sample: [0, 256, 0, 0, 0, 0] })
  ]
  const result = analyseVideo(frames, ['idle', 'reverse'])
  assert.deepEqual(
    result.anomalies.map((e) => e.kind),
    ['dark', 'black']
  )
})

test('video estimates frame rate over a burst, independent of output count', () => {
  const frames = Array.from({ length: 31 }, (_, i) => [
    desktopFrame((i * 100) / 30),
    desktopFrame((i * 100) / 30, { output: 1 })
  ]).flat()
  assert.equal(analyseVideo(frames, ['idle', 'resize']).peakHz, 300)
})
