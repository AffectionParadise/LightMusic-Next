import { userInfo } from '../../src/services/catalogue/userInfo'
import { enrich } from '../../src/services/sources/qs/search'
import { expect, it, vi, afterEach } from 'vitest'
import { lookup, lookupSchema, lookupSources } from '../../src/services/search/lookup'
import { orderResults } from '../../src/core/searchOrder'
import { anotherPage, repeatedSites, type SearchPage } from '../../src/shared/lookup'
import { supplement } from '../../src/services/catalogue/songFields'
import type { Entity, Local } from '../../src/shared/model'
const request = { kind: 'album', term: '晴天', source: 'ALL', page: 1 }
const card = (source: string, id: string, name = '晴天'): Entity => ({
  source,
  id,
  kind: 'album',
  name,
  by: '周杰伦'
})
const publish = { item: (t: Entity) => t, songs: (t: Local[]) => t }
const task = () => new AbortController()

it('综合搜索仅排除指定来源，单源直搜与限定分类仍独立校验', async () => {
  expect(lookupSources(request, 'NC,QQ')).not.toContain('NC')
  expect(lookupSources({ ...request, source: 'NC' }, 'NC')).toEqual(['NC'])
  const read = vi.fn()
  const category = { ...request, kind: 'programSearch', category: '有声书' }
  expect(await lookup(category, task().signal, publish, undefined, read, { excluded: 'ME' }))
    .toMatchObject({ sourcesExcluded: true, responded: 0, failed: [], more: false })
  expect(read).not.toHaveBeenCalled()
  expect(lookupSources({ ...category, source: 'ME' }, 'ME')).toEqual(['ME'])
  expect(lookupSchema.safeParse({ ...request, excluded: 'NC' }).success).toBe(false)
  expect(lookupSchema.safeParse({ ...request, querySnapshot: 0 }).success).toBe(false)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('validates source, category, bounds and strict IPC shape', () => {
  for (const field of [
    { term: ' ' },
    { term: 'a'.repeat(201) },
    { page: 0 },
    { page: 501 },
    { origin: 'unknown' },
    { source: 'bad' },
    { kind: 'playlistId' }
  ])
    expect(lookupSchema.safeParse({ ...request, ...field }).success).toBe(false)
  expect(() => lookupSources({ ...request, source: 'XM' })).toThrow('source')
  expect(() => lookupSources({ ...request, category: '有声书' })).toThrow('category')
  expect(lookupSources({ ...request, kind: 'programSearch', category: '有声书' })).toEqual(['ME'])
  expect(lookupSources({ ...request, ended: ['NC'] })).not.toContain('NC')
})
it('retains provider order, explicit Java order and stable cross-platform identity', () => {
  const a = card('NC', '1', '晴天 (Live)'),
    b = card('NC', '2'),
    c = card('KG', '2')
  expect(orderResults([[a, b, b]], '晴天', false)).toEqual([a, b])
  expect(orderResults([[a, b], [c]], '晴天', true, true)).toEqual([a, c, b])
  expect(orderResults([[a, b], [c]], '晴天', true)).toEqual([c, b, a])
  const artist = { ...c, kind: 'artist' }
  expect(orderResults([[c, artist]], '晴天', true)).toEqual([c, artist])
})
it.each(['伴奏', '现场', '翻唱', 'Remix'])(
  'honors requested version %s and keeps suggestions last',
  (version) => {
    const regular = card('NC', '1'),
      other = card('NC', '2', '晴天 (' + version + ')'),
      hint = { ...card('QS', '3'), suggestion: true },
      catalogue = { ...card('DB', '4'), catalogueMatch: true }
    expect(
      orderResults(
        [
          [hint, catalogue],
          [regular, other]
        ],
        '晴天 ' + version,
        true
      )
    ).toEqual([other, regular, catalogue, hint])
  }
)
it('legacy control publishes a bounded stable first screen, then updates metadata and isolates provider failures', async () => {
  vi.useFakeTimers()
  const preview = vi.fn()
  const result = lookup(
    request,
    task().signal,
    publish,
    preview,
    async (_, key, signal) => {
      if (key === 'QQ') throw Error('HTTP 403')
      if (key === 'NC') {
        const items = Array.from({ length: 14 }, (_, i) => card(key, String(i), '晴天现场'))
        await supplement(items.slice(0, 1), signal, async (item) => {
          await new Promise((r) => setTimeout(r, 270))
          item.image = 'updated'
        })
        return { items, songs: [] }
      }
      await new Promise((r) => setTimeout(r, 160))
      return { items: [card(key, '1')], songs: [] }
    },
    { legacy: true, legacyPreview: true }
  )
  await vi.advanceTimersByTimeAsync(101)
  expect(preview).toHaveBeenCalledOnce()
  const partial: SearchPage = preview.mock.calls[0][0]
  expect(partial.items).toHaveLength(8)
  expect(partial.items[0].image).toBeUndefined()
  await vi.runAllTimersAsync()
  const full = await result
  expect(full.items[0].image).toBe('updated')
  expect(partial.items[0].image).toBeUndefined()
  expect(full.items[8].name).toBe('晴天')
  expect(full.issues.QQ).toBe('restricted')
  expect(full.failed).toEqual(['QQ'])
})
it('cancels unpublished results and prevents stale callbacks', async () => {
  const controller = task(),
    preview = vi.fn()
  const pending = lookup(request, controller.signal, publish, preview, async (_, key) => ({
    items: [card(key, 'a')],
    songs: []
  }))
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(preview).not.toHaveBeenCalled()
})
it('stops a repeating source independently of other sources', async () => {
  const page = await lookup(request, task().signal, publish, vi.fn(), async (_, key) => ({
    items: ['NC', 'KG'].includes(key) ? [card(key, '1')] : [],
    songs: []
  }))
  const ended = repeatedSites([card('NC', '1')], page)
  expect(ended).toContain('NC')
  expect(ended).not.toContain('KG')
  expect(anotherPage(page, ended)).toBe(true)
  expect(anotherPage(page, repeatedSites(page.items, page))).toBe(false)
})

it('reads a 5sing profile without confusing an arbitrary document title with the artist', async () => {
  const response = vi
    .fn()
    .mockResolvedValueOnce(new Response('<title>声场音乐空间(别名) - 5sing音乐</title>'))
    .mockResolvedValueOnce(new Response('<title>页面暂时不可用</title>'))
  vi.stubGlobal('fetch', response)
  const station = () => userInfo('FS', '123', task().signal)
  expect((await station()).item.name).toBe('声场')
  await expect(station()).rejects.toThrow()
})
it('repairs Qishui release and credit IDs only for an exactly matching track', async () => {
  const track = { id: '121', album: { id: '321', name: '专辑' }, artists: [{ id: '222', name: '歌手' }] }
  vi.stubGlobal('fetch', async () => Response.json({ seo_track: { track } }))
  const rows = ['121', '122'].map((id) => ({
    id,
    source: 'QS',
    title: '样本',
    album: '',
    format: 'QS',
    duration: 120,
    artist: '歌手',
    remote: { id }
  }))
  await enrich(rows, task().signal)
  expect(rows[0]).toMatchObject({
    album: '专辑',
    remote: { releaseId: '321', credits: [{ id: '222', name: '歌手' }] }
  })
  expect(rows[1].album).toBe('')
  expect(rows[1].remote).toEqual({ id: '122' })
})
