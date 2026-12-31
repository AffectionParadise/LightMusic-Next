import { beforeEach, expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import type { Line } from '../../src/core/lyrics'
import { displayLyrics, placeCurrentLyric } from '../../src/main/work'
import { deferred } from '../helpers/deferred'

const { task } = vi.hoisted(() => ({ task: vi.fn() }))
vi.mock('electron', () => ({ app: { getAppPath: () => '.' }, nativeImage: {} }))
vi.mock('../../src/main/worker', () => ({ task, metadataTask: vi.fn() }))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn() }))
vi.mock('../../src/main/playback/localConversion', () => ({ scan: vi.fn() }))

beforeEach(() => { task.mockReset() })

const word = (text: string) => ({ text, startTime: 1, endTime: 2 })
const voices: Line[] = [
  { time: 1, text: '云', words: [word('云')], roman: 'yun', romanWords: [word('yun')], sub: 'Cloud',
    backing: [{ time: 1, text: '风', words: [word('风')], roman: 'feng', romanWords: [word('feng')] }] },
  { time: 8, text: '春の空', words: [] }
]
async function converted() {
  const s = empty()
  const refresh = vi.fn()
  const result = deferred<Line[]>()
  task.mockReturnValueOnce(result.promise)
  s.prefs.traditionalLyric = true
  displayLyrics(s, refresh, { voices })
  const lines = structuredClone(s.lines)
  lines[0].text = lines[0].words[0].text = '雲'
  lines[0].backing![0].text = lines[0].backing![0].words[0].text = '風'
  result.resolve(lines)
  await result.promise
  expect(refresh).toHaveBeenCalledOnce()
  return { s, refresh }
}

it('另一句还在加载日语词典时，主唱、和声和逐词读音已按原时间同步可见', async () => {
  const { s, refresh } = await converted()
  const pending = deferred<Line[]>()
  task.mockReturnValueOnce(pending.promise)
  s.prefs.romaji = true
  displayLyrics(s, refresh)
  expect(s.preparingReadings).toBe(true)
  expect(s.lines[0]).toMatchObject({
    text: '雲', words: [word('雲')], roman: 'yun', romanWords: [word('yun')], sub: 'Cloud',
    backing: [{ text: '風', words: [word('風')], roman: 'feng', romanWords: [word('feng')] }]
  })
  expect(task.mock.calls[1][1].lines[0].text).toBe('云')
  const finished = structuredClone(s.lines)
  finished[1].roman = 'ha ru no so ra'
  pending.resolve(finished)
  await pending.promise
  expect(s.lines[1].roman).toBe('ha ru no so ra')
  expect(s.preparingReadings).toBe(false)
  s.prefs.romaji = false
  displayLyrics(s, refresh)
  expect(s.lines[0]).toMatchObject({ text: '雲', providedRoman: 'yun', providedRomanWords: [word('yun')] })
  expect(s.lines[0].backing?.[0].roman).toBeUndefined()
  expect(s.lines[1].roman).toBeUndefined()
  expect(task).toHaveBeenCalledTimes(2)
})

it('同一文档关闭读音后拒绝迟到结果，换字形和同时间换文档均不借用旧歌词', async () => {
  const { s, refresh } = await converted()
  const stale = deferred<Line[]>()
  task.mockReturnValueOnce(stale.promise)
  s.prefs.romaji = true
  displayLyrics(s, refresh)
  s.prefs.romaji = false
  displayLyrics(s, refresh)
  expect(task.mock.calls[1][2].aborted).toBe(true)
  stale.resolve(voices)
  await stale.promise
  expect(s.lines[0].text).toBe('雲')
  expect(s.lines[0].roman).toBeUndefined()
  expect(refresh).toHaveBeenCalledOnce()
  const old = deferred<Line[]>()
  task.mockReturnValueOnce(old.promise)
  s.prefs.traditionalLyric = false
  s.prefs.script = 'cn'
  displayLyrics(s, refresh)
  expect(s.lines[0].text).toBe('云')
  task.mockResolvedValueOnce([{ time: 1, text: '海', words: [] }])
  displayLyrics(s, refresh, { lyric: '[00:01]海' })
  expect(s.lines[0].text).toBe('海')
  old.resolve(voices)
  await old.promise
  expect(s.lines[0].text).toBe('海')
  expect(refresh).toHaveBeenCalledTimes(2)
})

it('给无时间行校时会使正在生成的旧时间轴失效', async () => {
  const s = empty()
  s.prefs.romaji = true
  const refresh = vi.fn()
  const stale = deferred<Line[]>()
  const next = deferred<Line[]>()
  task.mockReturnValueOnce(stale.promise).mockReturnValueOnce(next.promise)
  displayLyrics(s, refresh, { voices: [{ ...voices[0], after: ['新行'] }, voices[1]] })
  expect(placeCurrentLyric(s, refresh, s.lyricRevision!, 0, 3500)).toBe(true)
  expect(s.lines[1]).toMatchObject({ time: 3.5, text: '新行' })
  expect(s.lyricRevision).toBe(2)
  expect(s.lyricDocument).toBe(1)
  stale.resolve(voices)
  await stale.promise
  expect(refresh).not.toHaveBeenCalled()
  next.resolve(structuredClone(s.lines))
  await next.promise
  expect(s.lines[1].time).toBe(3.5)
  expect(refresh).toHaveBeenCalledOnce()
})

it('词典失败后仍保留已转换字形与来源读音', async () => {
  const { s, refresh } = await converted()
  task.mockRejectedValueOnce(Error('词典不可用'))
  s.prefs.romaji = true
  displayLyrics(s, refresh)
  await vi.waitFor(() => expect(s.preparingReadings).toBe(false))
  expect(s.lines[0]).toMatchObject({ text: '雲', roman: 'yun' })
  expect(s.error).toContain('注音失败')
})

it('生成罗马音时只载入一次词典，注音受开关控制且词典变化后作废', async () => {
  const s = empty()
  s.prefs.romaji = true
  s.prefs.furigana = false
  const refresh = vi.fn()
  const next = deferred<Line[]>()
  task.mockReturnValueOnce(next.promise)
  displayLyrics(s, refresh, { voices })
  expect(task.mock.calls[0][1]).toMatchObject({ romaji: true, furigana: true })
  const result = structuredClone(s.lines)
  result[1].roman = 'ha ru no so ra'
  result[1].furigana = [{ start: 0, end: 1, reading: 'はる' }]
  next.resolve(result)
  await next.promise
  expect(s.lines[1].roman).toBe('ha ru no so ra')
  expect(s.lines[1].furigana).toBeUndefined()
  for (const enabled of [true, false, true]) {
    s.prefs.furigana = enabled
    displayLyrics(s, refresh)
    expect(s.preparingReadings).toBe(false)
    expect(s.lines[1].furigana).toEqual(enabled ? result[1].furigana : undefined)
    expect(task).toHaveBeenCalledOnce()
  }
  s.readingDictionary = '春=はる'
  task.mockResolvedValueOnce(result)
  displayLyrics(s, refresh)
  expect(s.preparingReadings).toBe(true)
  expect(s.lines[1].roman).toBeUndefined()
  expect(task).toHaveBeenCalledTimes(2)
  await vi.waitFor(() => expect(s.preparingReadings).toBe(false))
})
