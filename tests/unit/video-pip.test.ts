import { expect, it } from 'vitest'
import { pipBounds } from '../../src/core/videoPip'
import { commandSchema } from '../../src/main/commands'

it('keeps a usable picture and transport on portrait, wide and secondary displays', () => {
  for (const area of [
    { x: -1440, y: 40, width: 1440, height: 900 },
    { x: 40, y: -600, width: 800, height: 600 },
    { x: 0, y: 0, width: 2160, height: 1200 }
  ]) {
    for (const aspect of [16 / 9, 21 / 9, 9 / 16, 1, 0.1, 8, NaN]) {
      const b = pipBounds(area, aspect)
      expect(b.width).toBeGreaterThanOrEqual(320)
      expect(b.height).toBeGreaterThanOrEqual(180)
      expect(b.x).toBeGreaterThanOrEqual(area.x)
      expect(b.y).toBeGreaterThanOrEqual(area.y)
      expect(b.x + b.width).toBeLessThan(area.x + area.width)
      expect(b.y + b.height).toBeLessThan(area.y + area.height)
      expect(pipBounds(area, aspect, b)).toEqual(b)
    }
  }
})

it('recovers a previous window off the current desktop without applying the scale factor twice', () => {
  const area = { x: -1280, y: 20, width: 1280, height: 700 }
  const old = { x: 1630, y: -560, width: 520, height: 281 }
  expect(pipBounds(area, 1, old)).toEqual({ ...old, x: -520, y: 20 })
  const large = pipBounds(area, 1, { ...old, width: 2200, height: 1400 })
  expect(large.x + large.width).toBeLessThanOrEqual(0)
  expect(large.height).toBeLessThanOrEqual(area.height)
})

it('accepts only the bounded window protocol and rejects arbitrary navigation or options', () => {
  const prepare = { type: 'videoPip', action: 'prepare', session: 3, aspect: 1.78,
    id: '61044893-fd46-4fb1-b180-361f7582993e' }
  expect(commandSchema.safeParse(prepare).success).toBe(true)
  for (const bad of [{ session: -1 }, { aspect: Infinity }, { aspect: 0 }, { id: 'window' },
    { url: 'https://example.org' }, { action: 'show' }, { features: 'nodeIntegration=yes' }])
    expect(commandSchema.safeParse({ ...prepare, ...bad }).success).toBe(false)
  expect(commandSchema.safeParse({ type: 'videoPip', action: 'show', session: 3 }).success).toBe(true)
})
