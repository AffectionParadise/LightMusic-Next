import { describe, expect, it } from 'vitest'
import type { Frame } from '../../src/core/chorus'
import { phraseContext } from '../../src/core/chorusContext'
import { earlierTake } from '../../src/core/chorusEarlier'
import { cadence, breakAfterLine } from '../../src/core/chorusCadence'
import { recoveredAttack, repeatedRelease } from '../../src/core/chorusReleases'

const part = (start: number, end: number) => ({ kind: 'chorus' as const, start, end })
const line = (text: string, start: number, end: number) => ({
  text,
  start,
  end,
  sungUntil: end,
  timed: true
})
const frame = (energy = 74): Frame => ({ energy, shape: Float32Array.of(1, 1, 1) })

describe('compare the interior and the exterior of a musical phrase', () => {
  it('preserves temporal direction with a reversed recording and ignores data beyond an interruption', () => {
    const frames: (Frame | undefined)[] = Array.from({ length: 210 }, (_, i) => ({
      ...frame((i % 9) + 62),
      shape: Float32Array.of(1, 1 + (i % 5), 2)
    }))
    frames[31] = undefined
    const get = (data: (Frame | undefined)[], x: number, y: number, release: boolean) => {
      const result: number[] = []
      const add = phraseContext(data, x, y, release, 15)
      for (let k = -15; k <= 15; k++) add(result, k)
      return result
    }
    const a = get(frames, 55, 140, false)
    expect(a.length).toBe(31 * 60)
    expect(a.every(Number.isFinite)).toBe(true)
    expect(get(frames.slice().reverse(), 155, 70, true)).toEqual(a)
    frames[29] = frame(120)
    expect(get(frames, 55, 140, false)).toEqual(a)
  })
  it('adds a quieter take only with a distinct entrance, both halves and two later confirmations', () => {
    const moving: (Float32Array | undefined)[] = Array(440)
    const entry = new Float64Array(440),
      exit = new Float64Array(440)
    for (const k of [54, 170, 320])
      for (let i = 0; i < 54; i++)
        moving[k + i] = Float32Array.from({ length: 12 }, (_, b) => +(b === i % 12))
    const detect = (valid = true) => earlierTake(170, 224, 150, moving, entry, exit, () => valid)
    expect(detect()).toBeUndefined()
    entry[54] = 1
    // The matching pattern could extend into an instrumental loop.
    // Independently require a release at the end of this performance.
    expect(detect()).toBeUndefined()
    exit[108] = 0.5
    expect(detect()).toEqual({ start: 27, end: 54 })
    expect(detect(false)).toBeUndefined()
    for (let i = 27; i < 54; i++) moving[54 + i] = undefined
    expect(detect()).toBeUndefined()
    for (let i = 0; i < 54; i++) {
      moving[54 + i] = moving[170 + i]
      moving[320 + i] = undefined
    }
    expect(detect()).toBeUndefined()
  })
  it('uses the common loss of spectral movement and stops on missing observations', () => {
    const frames: (Frame | undefined)[] = Array.from({ length: 490 }, () => frame())
    const parts = [part(30, 60), part(140, 170), part(190, 220)]
    for (const t of parts)
      for (let i = -18; i < 0; i++) {
        const q = frames[2 * t.end + i]!
        q.shape = Float32Array.of(1 + Math.sin(i), 1 + Math.cos(i), 1)
      }
    expect(repeatedRelease(frames, parts)).toBe(60)
    const sparse = frames.slice()
    delete sparse[438]
    expect(repeatedRelease(sparse, parts)).toBeUndefined()
    frames[438] = undefined
    expect(repeatedRelease(frames, parts)).toBeUndefined()
    expect(repeatedRelease(frames, parts.slice(0, 2))).toBeUndefined()
  })
})
describe('sung boundaries', () => {
  it('restores a pickup after a deep breath only when both performances sustain the phrase', () => {
    const frames: (Frame | undefined)[] = Array.from({ length: 500 }, () => frame(72))
    const pair = [part(70, 98), part(150, 178)]
    for (let i = 125; i < 130; i++) frames[i] = frame(60)
    frames[130] = frame(53)
    expect(recoveredAttack(frames, pair, 70)).toBe(65.5)
    frames[293] = undefined
    expect(recoveredAttack(frames, pair, 70)).toBeUndefined()
    frames[293] = frame(72)
    frames[130] = frame(62)
    expect(recoveredAttack(frames, pair, 70)).toBeUndefined()
  })

  it('uses a short performance to locate a deep trough in a long lyric timestamp', () => {
    const frames: (Frame | undefined)[] = Array.from({ length: 340 }, () => frame())
    frames[150] = frame(61)
    expect(breakAfterLine(frames, 72, 4)).toBeUndefined()
    frames[151] = frame(58)
    expect(breakAfterLine(frames, 72, 4)).toBe(75)
    expect(breakAfterLine(frames, 72, 6)).toBeUndefined()
    frames[149] = undefined
    expect(breakAfterLine(frames, 72, 4)).toBeUndefined()
  })
  it('keeps a final response only when the next take also sings it', () => {
    const words = [
      line('甲', 71, 73),
      line('答', 74, 77),
      line('换', 99, 101),
      line('甲', 151, 153),
      line('答', 154, 157)
    ]
    const parts = [part(45, 73), part(125, 153)]
    const guess = { start: 45, end: 72 }
    const result = () => cadence([], words, parts, parts, parts, guess)
    expect(result()).toEqual({ start: 45, end: 77 })
    words[4].text = '别句'
    expect(result()).toEqual(guess)
    words[4].text = '答'
    words[2].start = 78
    expect(result()).toEqual(guess)
  })
  it('allows different opening words with matching entrances and a repeated hook', () => {
    const rows = [line('起', 35, 38), line('同', 39, 42), line('改', 115, 118), line('同', 119, 122)]
    const anchors = [part(35, 66), part(115, 146)]
    const phrases = [part(39, 67), part(119, 147), part(175, 203)]
    const guess = { start: 39, end: 67 }
    expect(cadence([], rows, phrases, anchors, anchors, guess).start).toBe(35)
    rows[2].start = 113
    expect(cadence([], rows, phrases, anchors, anchors, guess)).toEqual(guess)
  })
})
