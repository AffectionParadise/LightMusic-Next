import { afterEach, expect, it, vi } from 'vitest'
import { lookupSources } from '../../src/services/search/lookup'
import { searchSources } from '../../src/renderer/src/features/catalogue/searchOptions'
import { canAttemptPlayback, installedSources, musicSearchChannels, sourceChoices, sourceIndex } from '../../src/shared/sources'
import { canDownload } from '../../src/shared/download'
import { sourceAdapter } from '../../src/services/sources/registry'
import { qualityLabel, stream } from '../../src/services/online'
import { renditionChecksums } from '../../src/services/media/mediaResponse'
import { mediaHost } from '../../src/services/media/mediaPolicy'
import commons from '../../src/services/sources/wm'
import { commonsFile } from '../fixtures/commons'
import { flacPrefix } from '../helpers/media-header'

const signal = new AbortController().signal
const filename = '夜曲.flac'
const response = (...pages: unknown[]) => Response.json({ query: { pages } })
const initial = async () => {
  vi.stubGlobal('fetch', async () => response(commonsFile))
  return (await commons.search(filename, 1, signal))[0]
}
afterEach(() => vi.unstubAllGlobals())

it('维基共享仅保留显式适配器和旧曲目能力，不出现在用户选源列表', async () => {
  expect(sourceChoices).toEqual(['ALL', ...installedSources.filter(id => id !== 'WM')])
  expect(searchSources('music')).toEqual(['ALL', ...musicSearchChannels.filter(id => id !== 'WM')])
  expect(sourceIndex('WM')).toBe(19)
  expect(sourceAdapter('WM')).toBe(commons)
  const saved = await initial()
  expect(saved.source).toBe('WM')
  expect(canAttemptPlayback(saved)).toBe(true)
  expect(canDownload(saved)).toBe(true)
  expect(canDownload({ ...saved, noDownload: true })).toBe(false)
})

it('searches Commons only by explicit choice and keeps stable recording identity', async () => {
  const req = { term: '夜曲', kind: 'music', page: 1 } as const
  expect(lookupSources({ ...req, source: 'ALL' })).not.toContain('WM')
  expect(lookupSources({ ...req, source: 'WM' })).toEqual(['WM'])
  const calls: URL[] = []
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    expect(url.origin).toBe('https://commons.wikimedia.org')
    expect(init.credentials).toBe('omit')
    expect(init.redirect).toBe('error')
    calls.push(url)
    return Response.json({ query: { pages: [commonsFile] }, continue: { gsroffset: 60 } })
  })
  const [track] = await commons.search('File:' + filename, 1, signal)
  expect(calls[0].searchParams.get('titles')).toBe(commonsFile.title)
  expect(track).toMatchObject({
    title: '夜曲',
    artist: '原唱',
    duration: 175,
    remote: { id: '37_' + 'c'.repeat(40), fileSize: 16000000 }
  })
  expect(commons.page(track, String(track.remote!.id))).toBe('https://commons.wikimedia.org/?curid=37')
  expect((await commons.searchPage('夜曲 | *', 2, signal)).more).toBe(true)
  expect(calls[1].searchParams.get('gsroffset')).toBe('30')
  expect(calls[1].searchParams.get('gsrsearch')).not.toContain('|')
  expect(await commons.search('??', 1, signal)).toEqual([])
  expect(await commons.search(filename, 2, signal)).toEqual([])
  expect(calls).toHaveLength(2)
})

it('discards entries without an explicit CC0 dedication, exact title and original FLAC', async () => {
  const file = commonsFile.imageinfo[0]
  const replace = (patch: object) => ({ ...commonsFile, imageinfo: [{ ...file, ...patch }] })
  vi.stubGlobal('fetch', async () =>
    response(
      { ...commonsFile, ns: 0 },
      { ...commonsFile, title: 'File:另一首.flac' },
      { missing: true },
      replace({ mime: 'audio/mpeg' }),
      replace({ size: 0 }),
      replace({ duration: null }),
      replace({ sha1: 'a' }),
      replace({ url: file.url.replace('utm_source', 'token') }),
      replace({ extmetadata: { ...file.extmetadata, LicenseShortName: { value: 'CC BY' } } }),
      replace({
        extmetadata: {
          ...file.extmetadata,
          LicenseUrl: { value: 'https://example.org/publicdomain/zero/1.0/' }
        }
      })
    )
  )
  expect(await commons.search(filename, 1, signal)).toEqual([])
  for (const value of [
    'https://upload.wikimedia.org/wikipedia/commons/0/00/o.flac?a=1',
    'https://upload.wikimedia.org/wikipedia/commons/0/00/a%2Fb.flac',
    'https://upload.wikimedia.org.example.org/wikipedia/commons/0/00/a.flac'
  ])
    expect(mediaHost('WM', new URL(value))).toBe(false)
})

it.each(['play', 'download'] as const)(
  'revalidates %s and stops on replacement or removed license',
  async (purpose) => {
    const song = await initial()
    const file = commonsFile.imageinfo[0]
    for (const page of [
      { ...commonsFile, pageid: 38 },
      ...[{ sha1: 'b'.repeat(40) }, { duration: 15 }, { extmetadata: {} }].map((patch) => ({
        ...commonsFile,
        imageinfo: [{ ...file, ...patch }]
      }))
    ]) {
      const calls: string[] = []
      vi.stubGlobal('fetch', async (input: string) => {
        calls.push(new URL(input).hostname)
        return response(page)
      })
      await expect(stream(song, null, signal, 999000, purpose, false, false)).rejects.toThrow()
      expect(calls).toEqual(['commons.wikimedia.org'])
    }
  }
)

it('requires FLAC bytes and does not follow rewritten original URLs', async () => {
  const song = await initial()
  let deliver = () => new Response(flacPrefix(), { headers: { 'content-type': 'audio/flac' } })
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.hostname === 'commons.wikimedia.org') {
      expect(u.searchParams.get('pageids')).toBe('37')
      return response(commonsFile)
    }
    expect(u.hostname).toBe('upload.wikimedia.org')
    expect(u.search).toBe('')
    return deliver()
  })
  const get = () => stream(song, null, signal, 999000, 'download', false, false)
  const ok = await get()
  expect(qualityLabel(song, ok)).toContain('FLAC')
  expect(renditionChecksums.get(ok)).toBe('c'.repeat(40))
  await ok.body?.cancel()
  deliver = () => Response.redirect('https://upload.wikimedia.org/wikipedia/commons/0/00/wrong.flac')
  await expect(get()).rejects.toThrow()
  deliver = () => new Response('not audio', { headers: { 'content-type': 'audio/flac' } })
  await expect(get()).rejects.toThrow()
})

it('propagates API overload and cancellation without treating errors as empty pages', async () => {
  for (const [code, message] of [
    ['cirrussearch-too-busy-error', 'HTTP 503'],
    ['ratelimited', 'HTTP 429']
  ]) {
    vi.stubGlobal('fetch', async () => Response.json({ error: { code } }))
    await expect(commons.search('夜曲', 1, signal)).rejects.toThrow(message)
  }
  const cancel = new AbortController()
  vi.stubGlobal('fetch', async () => {
    cancel.abort()
    return response(commonsFile)
  })
  await expect(commons.search(filename, 1, cancel.signal)).rejects.toMatchObject({ name: 'AbortError' })
})
