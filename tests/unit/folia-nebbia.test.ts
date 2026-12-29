import { expect, it } from 'vitest'
import { nebbiaWindow } from '../../src/folia/nebbiaWindow'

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
