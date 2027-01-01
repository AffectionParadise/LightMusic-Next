import { expect, it } from 'vitest'
import { restoreDesk, deskFrame, deskHeight, deskTravelArea, dragDesk, constrainDesk,
  deskShape, deskPanel, deskTools } from '../../src/core/desktop'

const left = { x: -1920, y: -128, width: 1920, height: 1040 }

it('keeps the native frame fixed and exposes only visible controls on shaped desktops', () => {
  for (const platform of ['win32', 'linux']) {
    for (const y of [left.y + 4, 620]) {
      const reading = { x: -1300, y, width: 600, height: 120 }
      const { frame, underneath } = deskFrame(left, reading, false, platform)
      expect(frame).toEqual(deskFrame(left, reading, true, platform).frame)
      const idle = deskShape(frame, reading.height, underneath, 0, { x: 160, width: 280 })
      expect(idle).toEqual([{ x: 160, y: y - frame.y, width: 280, height: reading.height }])
      for (const height of [deskTools, deskPanel]) {
        const [line, controls] = deskShape(frame, reading.height, underneath, height)
        expect(frame.y + line.y).toBe(y)
        expect(controls).toEqual({ x: 85, y: underneath ? reading.height : deskPanel - height, width: 430, height })
      }
    }
  }
  expect(deskShape({ ...left, width: 320, height: 110 }, 100, false, deskPanel)[1])
    .toEqual({ x: 0, y: 0, width: 320, height: 10 })
})

it('opens only contiguous desktop seams and keeps outer edges safe', () => {
  const primary = { x: 0, y: 0, width: 1024, height: 768 }
  const above = { x: 128, y: -900, width: 1280, height: 900 }
  const screens = [primary, left, above, { ...primary, x: 1050 }].map(bounds => ({
    bounds, workArea: { ...bounds, height: bounds.height - 40 }
  }))
  const area = (i: number, x: number, y: number) => deskTravelArea(screens[i], screens, { x, y })
  const start = { x: -300, y: -50, width: 600, height: 100 }
  expect(dragDesk(start, area(1, -1, 400), 'move', -1, 450).x).toBe(-301)
  expect(dragDesk(start, area(0, 1, 400), 'move', 1, 450).x).toBe(-299)
  expect(dragDesk(start, area(2, 500, -1), 'move', 500, -1).y).toBe(-51)
  expect(dragDesk(start, area(0, 500, 1), 'move', 500, 1).y).toBe(-49)
  expect(area(0, 50, 1).y).toBe(0)
  expect(area(1, -1, -100).width).toBe(left.width)
  expect(area(0, 1023, 1).width).toBe(1024 + 1920)
})

it('uses physical seam coverage when the neighbour has a higher pixel density', () => {
  const a = { x: 0, y: 0, width: 2048, height: 1280 }
  const b = { x: 2048, y: 0, width: 1280, height: 720 }
  const screens = [{ bounds: a, workArea: a, scaleFactor: 1.25 }, { bounds: b, workArea: b, scaleFactor: 1.5 }]
  const area = (y: number) => deskTravelArea(screens[0], screens, { x: 1800, y },
    p => ({ x: p.x * 1.25, y: p.y * (p.x >= b.x ? 1.5 : 1.25) }))
  expect(area(805).width).toBe(a.width + b.width)
  expect(area(863).width).toBe(a.width + b.width)
  expect(area(864).width).toBe(a.width)
})

it('纵向混合缩放只开放物理共边，逻辑坐标相接时仍保留实际的屏间空隙', () => {
  const here = { x: 0, y: 0, width: 1280, height: 720 }
  const above = { x: -320, y: -720, width: 1280, height: 720 }
  const screens = [{ bounds: here, workArea: here, scaleFactor: 1.25 },
    { bounds: above, workArea: above, scaleFactor: 1.5 }]
  const travel = (x: number, gap = 0) => deskTravelArea(screens[0], screens, { x, y: 1 }, point =>
    point.y < 0 ? { x: -480, y: -1080 - gap } : { x: point.x * 1.25, y: point.y * 1.25 })
  expect(travel(1151).y).toBe(-720)
  expect(travel(1152)).toEqual(here)
  expect(travel(500, 24)).toEqual(here)
})

it('anchors desktop captions on a negative-coordinate display and restores relative positions', () => {
  const original = restoreDesk(left, 110)
  expect(original).toEqual({ x: -1536, y: 768, width: 1152, height: 110 })
  expect(restoreDesk(left, 110, { ...original, area: left })).toEqual(original)
  const resized = { x: -1440, y: -320, width: 1440, height: 900 }
  const moved = restoreDesk(resized, 110, { ...original, area: left })
  expect(moved.x).toBe(-1296)
  expect(moved.y + moved.height).toBeLessThanOrEqual(564)
  expect(restoreDesk(left, 110, { x: -810, y: 0, width: 612, height: 136 })).toEqual({
    x: -810,
    y: 13,
    width: 612,
    height: 110
  })
})
it('keeps the reading area in place while changing tools, including near the top', () => {
  const reading = restoreDesk(left, 100)
  const a = deskFrame(left, reading, false)
  const b = deskFrame(left, reading, true)
  expect(a.underneath).toBe(false)
  expect(a.frame.y + a.extra).toBe(reading.y)
  expect(b.frame.y + b.extra).toBe(reading.y)
  const high = dragDesk(reading, left, 'move', 0, -2000)
  const c = deskFrame(left, high, true)
  expect(c.underneath).toBe(true)
  expect(c.frame.y).toBe(high.y)
  expect(c.frame.y + c.frame.height).toBeLessThan(left.y + left.height)
})
it('snaps, resizes from either edge and stays inside very narrow work areas', () => {
  const start = restoreDesk(left, 100)
  const moved = constrainDesk(left, { ...start, x: -1897 }, true)
  expect(moved.x).toBe(-1904)
  const narrower = dragDesk(start, left, 'left', 2000, 0)
  expect(narrower.width).toBe(320)
  expect(narrower.x + narrower.width).toBe(start.x + start.width)
  const wider = dragDesk(start, left, 'right', 2000, 0)
  expect(wider.x).toBe(start.x)
  expect(wider.x + wider.width).toBe(-16)
  const narrow = restoreDesk({ x: 0, y: 0, width: 300, height: 480 }, 100)
  expect(narrow.width).toBe(268)
  expect(narrow.x).toBe(16)
})
it('reserves enough space for the maximum font, title and a two-line translation', () => {
  const p = { deskSize: 70, deskTitle: true, deskMode: 'dual', furigana: false }
  const h = deskHeight(p)
  expect(h).toBeGreaterThan(70 * 1.5 + 2 * 70 * 0.53 * 1.35 + 21 + 20)
  expect(h).toBeGreaterThan(deskHeight({ ...p, deskMode: 'next' }))
  expect(deskHeight({ ...p, deskMode: 'single' })).toBeLessThan(deskHeight({ ...p, deskMode: 'next' }))
})
it('给主行和跟唱行分别留出注音空间，双语两行仍能完整显示', () => {
  for (const size of [16, 32, 70]) {
    const p = { deskSize: size, deskTitle: true, furigana: true, deskMode: 'single' }
    const main = size * 2 + 22 + 20
    expect(deskHeight(p)).toBeGreaterThanOrEqual(main)
    expect(deskHeight({ ...p, deskMode: 'next' })).toBeGreaterThanOrEqual(main + Math.max(14, size * 0.6) * 2)
    expect(deskHeight({ ...p, deskMode: 'dual' })).toBeGreaterThanOrEqual(main + Math.max(14, size * 0.53) * 2.7)
  }
})
