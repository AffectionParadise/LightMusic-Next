import { expect, it } from 'vitest'
import { pipBounds, restorePip, settlePip } from '../../src/core/videoPip'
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
  const format = { type: 'videoPip', action: 'format', session: 3, aspect: 9 / 16 }
  expect(commandSchema.safeParse(format).success).toBe(true)
  for (const bad of [{ aspect: NaN }, { aspect: 0 }, { action: 'dismiss' }, { x: 45 }, { session: -1 }])
    expect(commandSchema.safeParse({ ...format, ...bad }).success).toBe(false)
})

const primary = { id: 1, workArea: { x: 0, y: 0, width: 1536, height: 816 }, scaleFactor: 1.25 }
const secondary = { id: 2, workArea: { x: -1920, y: -200, width: 1920, height: 1040 }, scaleFactor: 1 }
const displays = [primary, secondary]

it('snaps independently to every edge, including a negative work area and a shared seam', () => {
  const area = secondary.workArea
  const b = { x: -1910, y: -189, width: 400, height: 225 }
  const place = (x: number, y: number) => settlePip(area, 16 / 9, { ...b, x, y }, true, true)
  expect(place(b.x, b.y)).toEqual({ ...b, x: -1920, y: -200 })
  expect(place(-408, 602)).toEqual({ ...b, x: -400, y: 615 })
  expect(place(-1400, 603)).toEqual({ ...b, x: -1400, y: 615 })
  expect(place(-460, 590)).toEqual({ ...b, x: -460, y: 590 })
  expect(settlePip(area, 16 / 9, b, true, false)).toEqual(b)
})

it('follows the dragged axis and opposite edge, supports free resizing and real ultrawide ratios', () => {
  const area = primary.workArea
  const b = { x: 260, y: 320, width: 480, height: 270 }
  expect(settlePip(area, 16 / 9, { ...b, y: 230, height: 360 }, true, true, b))
    .toEqual({ x: 100, y: 230, width: 640, height: 360 })
  expect(settlePip(area, 16 / 9, { ...b, width: 640 }, true, true, b))
    .toEqual({ x: 260, y: 230, width: 640, height: 360 })
  expect(settlePip(area, 9 / 16, b, false, true)).toEqual(b)
  expect(pipBounds(area, 2.4)).toMatchObject({ width: 480, height: 200 })
})

it('remembers an attached corner without accumulating DPI rounding and survives unplugging', () => {
  const bounds = { x: -480, y: 570, width: 480, height: 270 }
  const saved = { bounds, display: secondary }
  expect(restorePip(displays, primary, 16 / 9, true, saved)).toEqual(saved)
  const moved = { ...secondary, scaleFactor: 1.5, workArea: { x: 1536, y: 0, width: 1280, height: 680 } }
  let next = restorePip([primary, moved], primary, 16 / 9, true, saved)
  for (let i = 0; i < 20; i++) next = restorePip([primary, moved], primary, 16 / 9, true, next)
  expect(next.bounds).toEqual({ ...bounds, x: 2336, y: 410 })
  expect(restorePip([primary], primary, 16 / 9, true, next).bounds).toEqual({ ...bounds, x: 1056, y: 546 })
  expect(restorePip([primary], primary, 9 / 16, true, next).bounds)
    .toEqual({ x: 1077, y: 0, width: 459, height: 816 })
})

it('reprojects a free position after rotation, and discards incomplete or invalid records', () => {
  const saved = { display: secondary, bounds: { x: -1180, y: 170, width: 440, height: 300 } }
  const rotated = { id: 2, workArea: { x: 40, y: -1280, width: 800, height: 1280 } }
  expect(restorePip([rotated], primary, 1, false, saved).bounds).toEqual({ x: 220, y: -790, width: 440, height: 300 })
  const original = restorePip(displays, primary, 1, true)
  for (const width of [0, Infinity, -50, NaN, 5.5])
    expect(restorePip(displays, primary, 1, true, { ...saved, bounds: { ...saved.bounds, width } })).toEqual(original)
  expect(restorePip(displays, primary, 1, true, JSON.parse('{"bounds":{}}'))).toEqual(original)
})
