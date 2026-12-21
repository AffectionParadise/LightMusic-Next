import { expect, it } from 'vitest'
import { trayPlacement } from '../../src/shared/tray'

it('opens next to the pointer on either taskbar edge and animates from the invocation', () => {
  const area = { x: 0, y: 40, width: 1280, height: 640 }
  const top = trayPlacement(area, { x: 640, y: 14 })
  expect(top.origin).toEqual({ x: 50, y: 0 })
  expect(top.bounds.y).toBe(40)
  const bottom = trayPlacement(area, { x: 1190, y: 698 })
  expect(bottom.bounds.x + bottom.bounds.width).toBe(1280)
  expect(bottom.bounds.y + bottom.bounds.height).toBe(680)
  expect(bottom.origin.y).toBe(100)
  expect(bottom.origin.x).toBeGreaterThan(50)
})

it('keeps the tray on negative-origin, side-taskbar and undersized displays', () => {
  for (const area of [
    { x: -1920, y: -420, width: 1880, height: 1080 },
    { x: 1920, y: 30, width: 1091, height: 718 },
    { x: -281, y: -317, width: 281, height: 317 }
  ]) {
    for (const dx of [-16, 0, 105, area.width / 2, area.width + 16]) {
      for (const dy of [-16, 135, area.height / 2, area.height + 16]) {
        const { bounds, origin } = trayPlacement(area, {
          x: area.x + Math.floor(dx),
          y: area.y + Math.floor(dy)
        })
        expect(bounds.x).toBeGreaterThanOrEqual(area.x)
        expect(bounds.y).toBeGreaterThanOrEqual(area.y)
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(area.x + area.width)
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(area.y + area.height)
        for (const edge of [origin.x, origin.y]) {
          expect(edge).toBeGreaterThanOrEqual(0)
          expect(edge).toBeLessThanOrEqual(100)
        }
      }
    }
  }
})
