import { expect, it } from 'vitest'
import { nextPhrase, fadeLimits, phraseTiming } from '../../src/core/lyricFocus'
import { blendPalette, readingContrast, readingVeil } from '../../src/core/lyricColor'
import { regularDefaults, spaciousDefaults, sameAppearance, unsungOpacity, validRegularAppearance } from '../../src/shared/regularAppearance'
import { vocalTimeline } from '../../src/core/vocals'
import type { Line } from '../../src/core/lyrics'
import type { RGB } from '../../src/core/artwork'

it('未唱字在旧预设上适配主题，手动亮度允许滑过原有预设值', () => {
  for (const look of [regularDefaults, spaciousDefaults]) {
    expect([false, true].map(light => unsungOpacity(look, light))).toEqual([60, 70])
    for (let contrast = 15; contrast <= 90; contrast++) {
      const fixed = { ...look, manualContrast: true as const, contrast }
      expect(validRegularAppearance(fixed)).toBe(true)
      expect(sameAppearance(fixed, look)).toBe(false)
      expect([false, true].map(light => unsungOpacity(fixed, light))).toEqual([contrast, contrast])
    }
    expect(unsungOpacity({ ...look, contrast: 53 }, true)).toBe(53)
    expect(validRegularAppearance({ ...look, manualContrast: 1 })).toBe(false)
    expect(validRegularAppearance({ ...look, manualContrast: true, extra: true })).toBe(false)
  }
})

it('预读跳过早入和声、器乐和歌手标签，保留同一刻进入的两个主唱', () => {
  const cue = (time: number, text = 'line'): Line => ({ time, text, words: [] })
  const lines: Line[] = [cue(0), { ...cue(2), kind: 'instrumental' }, cue(4, '女：'),
    { ...cue(4.05), backing: [{ ...cue(1), endTime: 6 }] }, cue(4.05), cue(7)]
  const track = vocalTimeline(lines)
  for (const time of [1, 2, 3.9, 4, 1]) {
    const cursor = track.position(time)
    expect(track.frame(cursor).active.has(lines[3].backing![0])).toBe(true)
    expect(nextPhrase(lines, track.timeAt(cursor))).toEqual({ start: 3, end: 5, time: 4.05 })
  }
  expect(nextPhrase(lines, 4.05).start).toBe(5)
  expect(nextPhrase(lines, 7).time).toBe(Infinity)
  expect(nextPhrase([], 0).start).toBe(0)
})

it('快句先回收交错再收短弹簧，停用动画时不重开', () => {
  expect(phraseTiming(820, 2, 1, 48, 100)).toEqual({ duration: 820, stagger: 48, hold: 100 })
  expect(phraseTiming(820, 1.1, 1, 48, 300)).toEqual({ duration: 820, stagger: 15, hold: 60 })
  expect(phraseTiming(820, 0.5, 2, 48, 300)).toEqual({ duration: 200, stagger: 0, hold: 0 })
  expect(phraseTiming(0, 2, 1, 0).duration).toBe(0)
})

it('保护译文时分别回收上下淡出并为字形预留余量', () => {
  expect(fadeLimits(339.28, 75.56, 295.16, 8)).toEqual({ top: 67, bottom: 36 })
  expect(fadeLimits(100, -3, 144, 6)).toEqual({ top: 0, bottom: 0 })
})

it('七个流体光斑从显示中的混合色接续，首尾无跳色', () => {
  const white: RGB[] = [[255, 255, 255]], black: RGB[] = [[0, 0, 0]]
  const middle = blendPalette(black, white, 0.5)
  expect(middle).toHaveLength(7)
  expect(middle[0]).toEqual([99, 99, 99])
  expect(blendPalette(middle, black, 0)).toBe(middle)
  expect(blendPalette(black, white, 1)).toBe(white)
  expect(blendPalette(white, [[20, 20, 20], [80, 155, 255]], 0.01)[6]).toEqual(white[0])
})

it('复用相邻取色结果时仍与逐像素完整搜索选择同一遮罩', () => {
  for (const base of [[13, 14, 30], [243, 241, 236]] as RGB[]) {
    const inks = [{ fg: [255, 255, 255] as RGB, alpha: 0.62, target: 3 },
      { fg: [125, 30, 70] as RGB, alpha: 0.91, target: 4.5 }]
    for (let i = 0; i < 256; i++) {
      const bg: RGB = [i, 255 - i, (i * 17) % 256]
      const applied = (i % 23) * 0.04
      expect(readingVeil(bg, base, inks, applied)).toBe(Math.max(applied, readingVeil(bg, base, inks)))
    }
  }
})

it('局部校正考虑半透明字色，足够清楚的底色不再加深', () => {
  const black: RGB = [10, 10, 10], white: RGB = [250, 250, 250]
  for (const [base, fg] of [[black, white], [white, black]]) {
    const inks = [{ fg, alpha: 0.6, target: 3 }, { fg, alpha: 0.9, target: 4.5 }]
    expect(readingVeil(base, base, inks)).toBe(0)
    const alpha = readingVeil(fg, base, inks)
    const result = fg.map((v, i) => v * (1 - alpha) + base[i] * alpha) as RGB
    expect(alpha).toBeGreaterThan(0)
    for (const ink of inks) expect(readingContrast(result, fg, ink.alpha)).toBeGreaterThanOrEqual(ink.target)
  }
})
