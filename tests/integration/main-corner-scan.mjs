// 使用 node --test tests/integration/main-corner-scan.mjs 运行，不访问桌面。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyseVideo } from '../helpers/main-corner-video.mjs'
import { edgeBands } from '../helpers/main-corner-scan.mjs'
import { blended, checkAlphaRim, checkRim, inRange } from '../helpers/window-rim.mjs'

test('透明留白内的真实面板边缘仍需检查，空白窗口不能通过', () => {
  const alpha = (x, y) => x >= 10 && x < 90 && y >= 10 && y < 50 ? 255 : 0
  for (const [x, y] of [[10, 30], [50, 10], [89, 30], [50, 49]]) {
    assert.deepEqual(checkAlphaRim(100, 60, alpha, (i, j) => i !== x || j !== y), { x, y, threshold: 1 })
  }
  assert.throws(() => checkAlphaRim(100, 60, () => 0, () => true), /没有可见内容/)
})

test('浅色系统标题栏允许抗锯齿混色，拒绝单独偏色的像素', () => {
  const dark = [29, 29, 29], light = [255, 255, 255]
  assert(blended([166, 165, 166], dark, light))
  assert(!blended([166, 158, 142], dark, light))
  assert(!blended([50, 55, 70], dark, dark))
})

test('四角与直边交界处不漏检、不重复，单个亮点或暗点也会报告', () => {
  const width = 181, height = 101, radius = 32
  const spots = new Map([
    ['6,0', [166, 158, 142]], ['174,0', [177, 171, 156]],
    ['31,69', [0, 0, 0]], ['149,69', [255, 255, 255]],
    ['32,0', [0, 0, 0]], ['148,100', [255, 255, 255]],
    ['0,32', [0, 0, 0]], ['180,68', [255, 255, 255]]
  ])
  const issues = checkRim({
    width, height, radius,
    pixel: (x, y) => spots.get([x, y].join(',')) ?? [60, 48, 28],
    expected: (_x, _y, color) => inRange(color, [29, 29, 29], [75, 58, 27])
  })
  assert.deepEqual(issues.map((v) => v.name), [
    'top-left', 'top-right', 'bottom-left', 'bottom-right', 'top', 'bottom', 'left', 'right'
  ])
  assert(issues.every((v) => v.count === 1))
})

test('窄窗裁小角区，保留中段，允许正常合成色差', () => {
  assert.deepEqual(checkRim({
    width: 93, height: 22, radius: 32,
    pixel: (x, y) => y === 0 && x === 11 ? [75, 58, 43] : [75, 58, 29],
    expected: (_x, _y, color) => inRange(color, [75, 58, 27])
  }), [{ name: 'top', count: 1, first: { x: 11, y: 0, rgb: [75, 58, 43] } }])
})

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
