import { afterEach, it, expect, vi } from 'vitest'
import { lookup } from '../../src/services/search/lookup'
import type { Entity, Local } from '../../src/shared/model'
import type { SearchPage } from '../../src/shared/lookup'
import { supplement } from '../../src/services/catalogue/songFields'

const request = { kind: 'album', term: '晴天', source: 'ALL', page: 1 }
const card = (source: string, id: string, name = '晴天'): Entity => ({
  source,
  id,
  name,
  kind: 'album',
  by: '甲',
  image: ''
})
it.each([
  ['qingting', '蜻蜓', '远山', '蜻蜓'],
  ['qingting', '蜻蜓', '倾听', '远山'],
  ['yellaw', 'yellow', 'fallow', 'yellow'],
  ['yellaw', 'yellow', 'yellab', '远山'],
  ['yellaw', 'yellow', 'yellaw', 'yellaw'],
  ['qingting 现场', '蜻蜓', '山海', '远山'],
  ['q1ngting', '蜻蜓', '山海', '远山']
])('applies only unambiguous weak fallback for %s (%s vs %s)', async (term, a, b, expected) => {
  const { songs } = await lookup(
    { ...request, kind: 'music', term },
    new AbortController().signal,
    publish,
    undefined,
    async (_, source) => ({
      items: [],
      songs:
        source === 'NC'
          ? ['远山', a, b].map((title, id) => ({
              title,
              id: String(id),
              source,
              artist: '甲',
              album: '',
              duration: 1,
              format: 'test'
            }))
          : []
    })
  )
  expect(songs[0].title).toBe(expected)
})

it('uses raw remote flags and credits before exposing public tracks', async () => {
  vi.useFakeTimers()
  const callback = vi.fn()
  const song: Local = {
    id: 'song',
    title: '晴天',
    artist: '其他人',
    album: '',
    source: 'NC',
    format: 'test',
    duration: 200
  }
  const page = lookup(
    { ...request, kind: 'music', term: '晴天 周杰伦' },
    new AbortController().signal,
    publish,
    callback,
    async (_, key) => {
      if (key === 'NC')
        return {
          items: [],
          songs: [
            { ...song, id: 'hint', title: '晴天 周杰伦', remote: { suggestion: true } },
            { ...song, id: 'catalogue', title: '晴天 周杰伦', remote: { catalogueMatch: true } }
          ]
        }
      if (key === 'KG') {
        await delay(300)
        return {
          items: [],
          songs: [
            { ...song, source: key, remote: { credits: [{ name: '周杰伦' }] } },
            { ...song, id: 'wrong', source: key }
          ]
        }
      }
      await delay(500)
      return { items: [], songs: [] }
    }
  )
  await vi.advanceTimersByTimeAsync(399)
  expect(callback).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(callback.mock.calls[0][0].songs.map((t: Local) => t.id)).toEqual(['song'])
  await vi.runAllTimersAsync()
  expect((await page).songs.map((t) => t.id)).toEqual(['song', 'wrong', 'catalogue', 'hint'])
})

const delay = (n: number) => new Promise<void>((resolve) => setTimeout(resolve, n))
const publish = { songs: (rows: Local[]) => rows, item: (t: Entity) => t }
const read =
  (ms: number, precise = false) =>
  async (_req: unknown, key: string, signal: AbortSignal) => {
    if (key === 'NC') {
      const items = Array.from({ length: 8 }, (_, i) => card(key, String(i), precise ? '晴天' : '晴天现场'))
      await supplement(items, signal, async (item) => {
        await delay(270)
        item.image = 'done'
      })
      return { items, songs: [] }
    }
    if (key === 'KG') {
      await delay(ms)
      return { items: [card(key, 'target')], songs: [] }
    }
    return { items: [], songs: [] }
  }
afterEach(() => {
  vi.useRealTimers()
})

it.each([99, 100, 160, 199, 200, 201, 219, 220, 300])(
  'bounds preview and locks only the visible prefix at %i ms',
  async (ms) => {
    vi.useFakeTimers()
    const callback = vi.fn<(p: SearchPage) => void>()
    const page = lookup(request, new AbortController().signal, publish, callback, read(ms))
    const at = Math.min(200, Math.max(100, ms))
    await vi.advanceTimersByTimeAsync(at - 1)
    expect(callback).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(callback).toHaveBeenCalledOnce()
    const head = callback.mock.calls[0][0].items
    expect(head).toHaveLength(1)
    expect(head[0].id).toBe(ms > 200 ? '0' : 'target')
    await vi.runAllTimersAsync()
    const result = await page
    expect(result.items).toHaveLength(9)
    expect(result.items.findIndex((t) => t.id === 'target')).toBe(ms > 200 ? 1 : 0)
    expect(result.items.find((t) => t.id === '0')?.image).toBe('done')
    expect(head[0].image).toBe('')
    expect(callback).toHaveBeenCalledOnce()
  }
)
it('bounds strong previews at three and refreshes only the final metadata', async () => {
  vi.useFakeTimers()
  const callback = vi.fn()
  const page = lookup(request, new AbortController().signal, publish, callback, read(300, true))
  await vi.advanceTimersByTimeAsync(100)
  expect(callback.mock.calls[0][0].items).toHaveLength(3)
  await vi.runAllTimersAsync()
  expect((await page).items.slice(0, 3).map((t) => [t.id, t.image])).toEqual([
    ['0', 'done'],
    ['1', 'done'],
    ['2', 'done']
  ])
})
it.each([{ page: 2 }, { retry: true }, { originalOrder: true }, {}])(
  'does not pin invisible results %j',
  async (options) => {
    vi.useFakeTimers()
    const callback = vi.fn()
    const page = lookup(
      { ...request, ...options },
      new AbortController().signal,
      publish,
      Object.keys(options).length ? callback : undefined,
      read(300)
    )
    await vi.runAllTimersAsync()
    expect((await page).items[0].id).toBe('originalOrder' in options ? '0' : 'target')
    expect(callback).not.toHaveBeenCalled()
  }
)
it('never starts the timer for suggestions or catalogue-only rows', async () => {
  vi.useFakeTimers()
  const callback = vi.fn()
  const page = lookup(request, new AbortController().signal, publish, callback, async (_, key) => {
    if (key !== 'NC') await delay(300)
    return {
      items: [{ ...card(key, 'x'), suggestion: key === 'NC', catalogueMatch: key !== 'NC' }],
      songs: []
    }
  })
  await vi.runAllTimersAsync()
  expect((await page).items.length).toBeGreaterThan(0)
  expect(callback).not.toHaveBeenCalled()
})
it('cancels a pending weak fallback without leaking into another search', async () => {
  vi.useFakeTimers()
  const callback = vi.fn()
  const controller = new AbortController()
  const page = lookup(request, controller.signal, publish, callback, read(300))
  const cancelled = expect(page).rejects.toMatchObject({ name: 'AbortError' })
  await vi.advanceTimersByTimeAsync(160)
  controller.abort()
  await vi.runAllTimersAsync()
  await cancelled
  expect(callback).not.toHaveBeenCalled()
})
it('ranks on excerpts but publishes only public fields and leaves library inputs unchanged', async () => {
  const song: Local = {
    source: 'NC',
    id: 'one',
    artist: '甲',
    title: '晴天',
    album: '',
    format: 'test',
    duration: 1
  }
  const lyric = { text: '今天晴天', ranges: [[2, 4] as [number, number]] }
  const saved: Local[] = []
  const preview = vi.fn()
  const result = await lookup(
    { ...request, kind: 'lyricSearch' },
    new AbortController().signal,
    {
      ...publish,
      songs: (rows) => {
        saved.push(...rows)
        return rows.map((t) => ({ ...t, remote: undefined }))
      }
    },
    preview,
    async (_, key) =>
      key === 'NC'
        ? {
            items: [],
            songs: [song, { ...song, id: 'two', title: '远山', remote: { test: true } }],
            lyricHits: { two: lyric }
          }
        : { items: [], songs: [] }
  )
  expect(result.songs.map((t) => t.id)).toEqual(['two', 'one'])
  expect(result.songs[0].lyricHit).toEqual(lyric)
  expect(result.songs[0]).not.toHaveProperty('remote.test')
  expect(saved[0]).not.toHaveProperty('lyricHit')
  expect(saved[0].remote).toEqual({ test: true })
  expect(preview).not.toHaveBeenCalled()
})
