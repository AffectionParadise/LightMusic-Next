import { expect, it } from 'vitest'
import { resizeHit } from '../../src/main/windows/monitorGrips'

it.each([1, 1.25, 1.5, 1.75, 2])(
  'keeps the eight resize targets on the physical perimeter at %sx',
  (scale) => {
    const w = 965,
      h = 711
    const edge = Math.round(8 * scale)
    const hit = (x: number, y: number) => resizeHit(x, y, w, h, scale)
    for (let offset = 0; offset < edge; offset++) {
      expect([
        hit(offset, 100),
        hit(w - 1 - offset, 100),
        hit(100, offset),
        hit(100, h - 1 - offset)
      ]).toEqual([10, 11, 12, 15])
      expect([
        hit(offset, offset),
        hit(w - 1 - offset, offset),
        hit(offset, h - 1 - offset),
        hit(w - 1 - offset, h - 1 - offset)
      ]).toEqual([13, 14, 16, 17])
    }
    for (const [x, y] of [
      [-1, 0],
      [0, -1],
      [w, h - 1],
      [w - 1, h],
      [edge, edge],
      [w - 1 - edge, h - 1 - edge],
      [w / 2, h / 2]
    ])
      expect(hit(x, y)).toBe(0)
  }
)
