import { expect, it, vi } from 'vitest'
import { coversOutput } from '../../src/main/windows/fullscreenBounds'

function edges(values: number[], offset = 0) {
  const b = Buffer.alloc(40)
  values.forEach((edge, i) => b.writeInt32LE(edge, offset + 4 * i))
  return b
}

const left = [-1920, -120, 0, 960]
const right = [0, 0, 2560, 1600]

it('compares mixed-scale outputs in physical coordinates, including portrait displays', () => {
  for (const screen of [left, right, [2560, -320, 4000, 2240]]) {
    const info = edges(screen, 4)
    const spans = vi.fn(() => false)
    expect(coversOutput(edges(screen), info, false, true, spans)).toBe(true)
    for (let i = 0; i < 4; i++) {
      const near = [...screen]
      near[i] += i < 2 ? 1 : -1
      expect(coversOutput(edges(near), info, false, false, spans)).toBe(true)
      near[i] += i < 2 ? 1 : -1
      expect(coversOutput(edges(near), info, false, false, spans)).toBe(false)
    }
    expect(spans).not.toHaveBeenCalled()
  }
})

it('yields only fully covered outputs and ignores resize borders on maximized apps', () => {
  const full = edges([-1920, -120, 2560, 1600])
  const bordered = edges([-8, -8, 2568, 1608])
  for (const screen of [left, right]) {
    const info = edges(screen, 4)
    expect(coversOutput(full, info, false, false, () => true)).toBe(true)
    expect(coversOutput(edges(screen === left ? right : left), info, false, false, () => true)).toBe(false)
    expect(coversOutput(bordered, info, true, false, () => true)).toBe(false)
    expect(coversOutput(bordered, info, false, true, () => true)).toBe(false)
    expect(coversOutput(bordered, info, false, false, () => false)).toBe(false)
  }
  const partial = edges([-1600, -20, 2560, 1600])
  expect(coversOutput(partial, edges(left, 4), false, false, () => true)).toBe(false)
  expect(coversOutput(partial, edges(right, 4), false, false, () => true)).toBe(true)
})
