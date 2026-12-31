import { expect, it } from 'vitest'
import { nebbiaWindow } from '../../src/folia/nebbiaWindow'
import { mergeNebbiaRows } from '../../src/folia/nebbiaFreeze'

const song = Array.from({ length: 5813 }, (_, i) => ({ startTime: 1 + i * 4 }))

it('雾笺保留短歌词的整首上下文和数组引用', () => {
  for (const lines of [[], song.slice(0, 256)]) {
    const scene = nebbiaWindow(lines, 280)
    expect(scene.lines).toBe(lines)
    expect(scene).toMatchObject({ start: -Infinity, end: Infinity, offset: 0, tail: true })
  }
})

it('长歌词只准备附近场景，跨段时保留前后文和原始行号', () => {
  const first = nebbiaWindow(song, 0)
  const next = nebbiaWindow(song, song[64].startTime)
  expect(first.start).toBe(-Infinity)
  expect(first.end).toBe(next.start)
  expect(first.tail).toBe(false)
  expect(next.lines[64 - next.offset]).toBe(song[64])
  expect(next.lines.slice(0, 48)).toEqual(first.lines.slice(-48))
  for (let index = 0; index < song.length; index += 17) {
    const time = song[index].startTime
    const part = nebbiaWindow(song, time)
    expect(part.start).toBeLessThanOrEqual(time)
    expect(part.end).toBeGreaterThan(time)
    expect(part.lines.length).toBeLessThanOrEqual(112)
    expect(part.lines[index - part.offset]).toBe(song[index])
    expect(part.tail).toBe(part.lines.at(-1) === song.at(-1))
  }
})

it('倒拖、同一时间的多行歌词和片尾不会反复请求无效场景', () => {
  const lines = song.slice()
  lines[64] = { ...lines[63] }
  const end = nebbiaWindow(lines, 30000)
  expect(end.tail).toBe(true)
  expect(end.end).toBe(Infinity)
  const pair = nebbiaWindow(lines, lines[63].startTime)
  expect(pair.lines[63 - pair.offset]).toBe(lines[63])
  expect(pair.lines[64 - pair.offset]).toBe(lines[64])
  expect(pair.start).toBe(lines[63].startTime)
  expect(pair.end).toBeGreaterThan(pair.start)
  expect(nebbiaWindow(lines, 0).tail).toBe(false)
})

it('跨段按原行号保留重叠行，并保留仍在淡出的窗口外行', () => {
  const row = (i: number) => ({ songRow: i, t: i * 4 })
  const layout = (i: number) => ({ end: i * 4 + 2, fogAt: i * 4 + 5, breathUntil: -Infinity, x: i })
  const old = Array.from({ length: 88 }, (_, i) => row(i))
  const laid = old.map(item => layout(item.songRow))
  laid[39].fogAt = 250
  const fresh = Array.from({ length: 112 }, (_, i) => row(i + 40))
  const result = mergeNebbiaRows(fresh, old, laid, 64 * 4, 4)
  expect(result.source.map(item => item.songRow)).toContain(39)
  expect(result.source.map(item => item.songRow)).not.toContain(0)
  expect(result.fixed.get(39)).toBe(laid[39])
  expect(result.fixed.get(64)).toBe(laid[64])
  expect(result.fixed.has(65)).toBe(false)
  expect(result.fixed.has(100)).toBe(false)
  expect(new Set(result.source.map(item => item.songRow)).size).toBe(result.source.length)
})

it('倒拖及相同时间的行使用原行号，片尾行不复用', () => {
  const old = [
    { songRow: 70, t: 200 }, { songRow: 71, t: 200 }, { songRow: 72, t: 204 },
    { t: 300, credits: 'title' }
  ]
  const laid = old.map((item, index) => ({ end: item.t + 1, fogAt: item.t + 2, breathUntil: -Infinity, marker: index }))
  const fresh = [{ songRow: 69, t: 196 }, ...old.slice(0, 3)]
  const result = mergeNebbiaRows(fresh, old, laid, 200, 4)
  expect(result.fixed.get(70)).toBe(laid[0])
  expect(result.fixed.get(71)).toBe(laid[1])
  expect(result.fixed.has(69)).toBe(false)
  // 204 秒的行还未出现，仍需参与后续布局。
  expect([...result.fixed.keys()]).toEqual([70, 71])
  expect(result.source).toEqual(fresh)
})

it('窗口旧末行获得下一行时间时重新计算，避免保留错误的无限持续时间', () => {
  const old = [{ songRow: 87, t: 348, end: 350, next: Infinity }]
  const laid = [{ end: 350, fogAt: Infinity, breathUntil: -Infinity }]
  const fresh = [{ songRow: 87, t: 348, end: 350, next: 352 }]
  const result = mergeNebbiaRows(fresh, old, laid, 256, 4)
  expect(result.fixed.has(87)).toBe(false)
})

it('大幅前跳时不会永久保留旧窗口误认为末行的字幕', () => {
  const old = [{ songRow: 87, t: 348, end: 350, next: Infinity }]
  const laid = [{ end: 350, fogAt: Infinity, breathUntil: Infinity }]
  const fresh = [{ songRow: 160, t: 640, end: 642, next: 644 }]
  const result = mergeNebbiaRows(fresh, old, laid, 640, 4, 256)
  expect(result.source).toEqual(fresh)
  expect(result.fixed.size).toBe(0)
})

it('未来句已经开始呼气时保留其落笔位置，其余未出现的行继续参与避让', () => {
  const source = [1, 2].map(songRow => ({ songRow, t: 20 + songRow }))
  const laid = [19, 21].map(appearBreathAt => ({ appearBreathAt, end: 25, fogAt: 26, breathUntil: 27 }))
  const { fixed } = mergeNebbiaRows(source, source, laid, 20, 3)
  expect(fixed.get(1)).toBe(laid[0])
  expect(fixed.has(2)).toBe(false)
})
