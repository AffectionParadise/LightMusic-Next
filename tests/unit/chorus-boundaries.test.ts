import { expect, it } from 'vitest'
import { ChorusAudio, estimatedChorus, lyricRepeats, type Frame } from '../../src/core/chorus'

function phrase(start: number, labels: string[], spacing = 4) {
  return labels.map((text, i) => ({
    time: start + i * spacing,
    endTime: start + (i + 1) * spacing - 0.25,
    words: [],
    text
  }))
}
const hook = [
  '星光照在我的背包',
  '我们离开熟悉的街',
  '海浪轻轻拍着堤岸',
  '灯火慢慢亮起来',
  '一直走到天边',
  '看见另一座山'
]
const verse = ['在黄昏出发', '带一把雨伞', '不经意间回头看', '风吹过山谷', '水流向远方', '小路依旧蜿蜒']
it('keeps an entire refrain before a repeated second half', () => {
  const stanza = [...verse, ...hook]
  const lines = [...phrase(52, stanza), ...phrase(158, stanza), ...phrase(207, hook)]
  const found = estimatedChorus(lyricRepeats(lines, 265))
  expect(found[0]).toMatchObject({ start: 52, end: 99.75 })
  expect(found[1]).toMatchObject({ start: 158, end: 205.75 })
})
it('prefers a complete central stanza over an equally repeated intro or late echo', () => {
  const lines = [...phrase(4, verse), ...phrase(60, hook), ...phrase(124, verse), ...phrase(174, hook)]
  expect(estimatedChorus(lyricRepeats(lines, 240)).map((r) => r.start)).toEqual([60, 174])
  expect(
    estimatedChorus(lyricRepeats([...phrase(225, hook.slice(0, 3)), ...phrase(263, hook.slice(0, 3))], 321))
  ).toEqual([])
})
it('does not trim all three supported performances to a louder suffix', () => {
  const frames = Array.from({ length: 420 }, (_, i) => ({ shape: Float32Array.of(i % 5, 1), energy: 50 }))
  const full = [35, 100, 160].map((start) => ({ start, end: start + 38 }))
  const suffix = full.map((r) => ({ ...r, start: r.start + 14 }))
  const scan = new ChorusAudio({
    frames,
    sections: suffix.slice(0, 2).map((r) => ({ ...r, kind: 'chorus', estimate: 'audio' }))
  })
  const found = estimatedChorus(
    [
      { ranges: full, strong: true, score: 49 },
      { ranges: suffix, strong: true, score: 25 }
    ],
    scan
  )
  expect(found.map((r) => r.start)).toEqual([35, 100, 160])
})
it('uses a changed last line up to a break without crossing the instrumental', () => {
  const lines = [
    ...phrase(35, [...hook, '今天刚刚起航']),
    ...phrase(79, ['转入第二段']),
    ...phrase(122, [...hook, '雨后会有彩虹']),
    ...phrase(160, ['等待下一个天明'])
  ]
  expect(estimatedChorus(lyricRepeats(lines, 202, 0.5)).map((r) => [r.start, r.end])).toEqual([
    [34.5, 62.25],
    [121.5, 149.25]
  ])
})
it('uses the common boundary when a final full-speed performance drops the post-chorus', () => {
  const body = [...hook, ...verse]
  const lines = [
    ...phrase(50, body),
    ...phrase(145, body),
    ...phrase(220, [
      ...hook,
      '从南往北走过漫长的路',
      '雨后的湖水泛起蓝色',
      '小小的鱼消失在水里',
      '有一座桥等待着我'
    ])
  ]
  const found = estimatedChorus(lyricRepeats(lines, 290))
  expect(found.map((p) => [p.start, p.end])).toEqual([
    [50, 73.75],
    [145, 168.75],
    [220, 243.75]
  ])
})
it('checks for a recurring accompaniment even when the loop is much louder than its surroundings', () => {
  const frames: Frame[] = Array.from({ length: 240 }, (_, i) => {
    const inside = (i >= 40 && i < 76) || (i >= 144 && i < 180)
    return {
      shape: inside ? Float32Array.of(i % 4, 3 - (i % 4), 1) : Float32Array.of(1, 1, 1),
      energy: inside ? 65 : 40
    }
  })
  expect(ChorusAudio.scan(frames).sections).toEqual([])
})
it('suppresses audio-only marks inside a known instrumental gap but accepts them without lyrics', () => {
  const audio = new ChorusAudio({
    frames: [],
    sections: [30, 120].map((start) => ({ start, end: start + 22, kind: 'chorus', estimate: 'audio' }))
  })
  const lines = phrase(4, verse).concat(
    phrase(67, hook),
    phrase(163, ['远处的树林刚刚苏醒', '太阳照亮归途'])
  )
  expect(estimatedChorus(lyricRepeats(lines, 190), audio)).toEqual([])
  expect(estimatedChorus(lyricRepeats([], 190), audio)).toHaveLength(2)
})
it('recognizes one recurring hook with alternate answers and rejects mismatched rhythms', () => {
  const take = (i: number, start: number) =>
    phrase(start, [hook[0], verse[i], hook[2], verse[i + 1], verse[i + 2]], 5)
  const lines = [...take(0, 39), ...take(1, 130), ...take(2, 155)]
  expect(estimatedChorus(lyricRepeats(lines, 220)).map((r) => r.start)).toEqual([39, 130, 155])
  lines[11].time += 2
  expect(estimatedChorus(lyricRepeats(lines, 220))).toEqual([])
})
