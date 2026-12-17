import { describe, it, expect } from 'vitest'
import {
  lyricOffset,
  linePosition,
  scrollByStep,
  advanceScroll,
  snapValue
} from '../../src/core/componentMotion'

describe('desktop lyric viewport', () => {
  it('uses the timed word widths for the reading point, including gaps', () => {
    const line = {
      time: 1,
      text: 'ab',
      words: [
        { text: 'a', startTime: 1, endTime: 3 },
        { text: 'b', startTime: 4, endTime: 5 }
      ]
    }
    const pos = (at: number) => linePosition(line, 6, at, [0, 0.2, 1])
    expect(pos(0)).toBe(0)
    expect(pos(2)).toBeCloseTo(0.1)
    expect(pos(3.7)).toBeCloseTo(0.2)
    expect(pos(4.5)).toBeCloseTo(0.6)
    expect(pos(6)).toBe(1)
    expect(linePosition(line, 6, 3.5, [])).toBe(0.5)
  })
  it('snaps on seeks and only moves a short distance on playback', () => {
    const offset = (dt: number) => lyricOffset(140, 500, 200, 0.55, 0.56, dt, false)
    expect(offset(-1)).toBeCloseTo(166)
    expect(offset(1)).toBeCloseTo(166)
    expect(offset(1 / 60)).toBeGreaterThan(140)
    expect(offset(1 / 60)).toBeLessThan(146)
    expect(lyricOffset(200, 500, 200, 1, 1, 1, false)).toBe(300)
    expect(lyricOffset(20, 100, 120, 0.5, 0.6, 0.1, false)).toBe(0)
  })
  it('uses overlapping pages when motion is reduced', () => {
    const page = (at: number) => lyricOffset(0, 500, 200, at, at, 0.01, true)
    expect([page(0.3), page(0.33), page(0.63), page(0.64)]).toEqual([0, 160, 160, 300])
  })
})
describe('scroll and step controls', () => {
  it('accumulates wheel input, reverses from the viewport and stays in bounds', () => {
    const start = scrollByStep(undefined, 10, 200, 360)
    const moving = advanceScroll(start, 0.06, 360)
    expect(scrollByStep(moving, moving.position, 200, 360).destination).toBe(360)
    const reversed = scrollByStep(moving, moving.position, -50, 360)
    expect(reversed.velocity).toBe(0)
    expect(reversed.destination).toBeCloseTo(moving.position - 50)
    expect(advanceScroll(start, 1, 100)).toEqual({ velocity: 0, destination: 100, position: 100 })
  })
  it('matches at different frame rates and settles at rest', () => {
    const start = scrollByStep(undefined, 700, -300, 1000)
    const a = advanceScroll(start, 0.1, 1000)
    const b = advanceScroll(advanceScroll(start, 0.04, 1000), 0.06, 1000)
    expect(a.position).toBeCloseTo(b.position, 8)
    expect(a.velocity).toBeCloseTo(b.velocity, 8)
    expect(advanceScroll(a, 1, 1000)).toEqual({ velocity: 0, destination: 400, position: 400 })
  })
  it('rounds decimal steps relative to the minimum', () => {
    expect(snapValue(0.8251, 0.5, 2, 0.05)).toBe(0.85)
    expect(snapValue(-0.201, -1, 1, 0.01)).toBe(-0.2)
    expect(snapValue(-20, -12, 12, 1)).toBe(-12)
    expect(snapValue(1.2, 0, 1, 0.05)).toBe(1)
  })
})
