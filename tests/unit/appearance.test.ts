import { expect, it } from 'vitest'
import { palette, fluid, nebula } from '../../src/core/artwork'
import { wordMotion, coverSpring, rowSpring } from '../../src/core/motion'
import { lyricWords, parseLyric } from '../../src/core/lyrics'
import { recipe, light, picture, recipes, scenePicture, motions } from '../../src/shared/appearance'
import { commandSchema } from '../../src/main/commands'

it('keeps the source in each Java preset and reads previous Electron pictures', () => {
  const base = { ...light, source: 'custom', image: 'e5160916-be54-44cd-8861-c665699c6047.png' }
  const command = { type: 'picture', key: 'home', value: picture }
  expect(commandSchema.safeParse(command).success).toBe(true)
  const old = { prefs: picture, scenes: { home: picture } }
  expect(scenePicture(old, 'player')).toMatchObject({ ...picture, texture: 'original' })
  expect(scenePicture({ ...old, scenes: {} }, 'player').texture).toBe('fluid')
  for (const i of recipes.keys()) {
    const value = recipe(base, i)
    expect(value.image).toBe(base.image)
    expect(value.source).toBe('custom')
    for (const motion of motions)
      expect(commandSchema.parse({ ...command, value: { ...value, motion } })).toEqual({
        ...command,
        value: { ...value, motion }
      })
  }
  for (const invalid of [
    { fps: 0 },
    { texture: 'bad' },
    { fade: 9999 },
    { color: 'url(file:///)' },
    { strength: -1 }
  ]) {
    expect(commandSchema.safeParse({ ...command, value: { ...picture, ...invalid } }).success).toBe(false)
  }
})
it('derives stable colors and time-dependent fields from opaque artwork', () => {
  const data = new Uint8ClampedArray([
    240, 20, 30, 255, 240, 20, 30, 255, 20, 55, 190, 255, 255, 255, 255, 0
  ])
  const { colors, pair } = palette(data)
  expect(colors).toEqual([
    [240, 20, 30],
    [20, 55, 190]
  ])
  expect(pair[0]).not.toEqual(pair[1])
  expect(palette(new Uint8ClampedArray(4)).colors).toHaveLength(1)
  for (const render of [fluid, nebula]) {
    function frame(t: number) {
      const dst = new Uint8ClampedArray(48 * 32 * 4)
      render(dst, 48, 32, colors, t)
      return dst
    }
    const a = frame(0)
    expect(frame(0)).toEqual(a)
    expect(frame(2)).not.toEqual(a)
    expect(a.filter((_, i) => i % 4 === 3).every((a) => a === 255)).toBe(true)
  }
})
it('uses a flowing, grain-free default and samples the same field at different resolutions', () => {
  expect(light).toMatchObject({ texture: 'fluid', motion: 'flow', source: 'cover', grain: 0 })
  const frame = (size: number) => {
    const dst = new Uint8ClampedArray(size * size * 4)
    fluid(
      dst,
      size,
      size,
      [
        [20, 45, 190],
        [247, 134, 90]
      ],
      0.7
    )
    return dst
  }
  const small = frame(33)
  const large = frame(65)
  const sampled = large.filter(
    (_, i) => (Math.floor(i / 4) % 65) % 2 === 0 && Math.floor(i / (4 * 65)) % 2 === 0
  )
  expect(sampled).toEqual(small)
})
it('settles both cover axes and lyric rows, lifting sustained words more than short ones', () => {
  const frames = coverSpring(1, 0.8)
  expect(frames[0].scale).toBe('1 1')
  expect(frames.at(-1)?.scale).toBe('0.8 0.8')
  expect(rowSpring[0]).toBe(1)
  expect(Math.min(...rowSpring)).toBeLessThan(0)
  expect(rowSpring.at(-1)).toBe(0)
  expect(wordMotion(500, 1600, true).glow).toBe(1)
  expect(wordMotion(500, 1600, true).offset).toBeLessThan(wordMotion(120, 180, true).offset)
  expect(wordMotion(2000, 1600, true)).toEqual({ offset: 0, glow: 0 })
})
it('eases the glow through a syllable and its release without changing desktop timing', () => {
  const short = wordMotion(120, 180, true)
  expect(short.glow).toBeGreaterThan(0)
  expect(short.glow).toBeLessThan(wordMotion(500, 1600, true).glow)
  expect(wordMotion(120, 180, false).glow).toBeLessThan(short.glow)
  expect(wordMotion(250, 180, true).glow).toBeGreaterThan(0)
  expect(wordMotion(530, 180, true)).toEqual({ offset: 0, glow: 0 })
  expect(wordMotion(-120, 180, true)).toEqual({ offset: 0, glow: 0 })
  expect(wordMotion(120, 180, true, 'desktop').glow).toBe(0)
})
it('keeps timed words intact and distributes line timing across graphemes without pausing on spaces', () => {
  const timed = parseLyric('[00:01]<50,190>晚风<400,1200>来信')[0]
  expect(lyricWords(timed, 4)).toBe(timed.words)
  const plain = parseLyric('[00:01]晚风 Blue 👩‍🎤')[0]
  const words = lyricWords(plain, 8)
  expect(words.map((w) => w.text)).toEqual(['晚', '风', ' ', 'Blue', ' ', '👩‍🎤'])
  expect(words[3]).toEqual({ text: 'Blue', startTime: 3, endTime: 7 })
  expect(words.at(-1)?.endTime).toBe(8)
  expect(lyricWords(plain, 1)).toEqual([])
  expect(lyricWords(parseLyric('no timestamps')[0], 10)).toEqual([])
})
