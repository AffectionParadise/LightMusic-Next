// Run with node --test tests/integration/main-corner-scan.mjs. No desktop access.
import { test } from 'node:test'
import assert from 'node:assert/strict'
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
