import { afterEach, expect, it, vi } from 'vitest'
import { requireSource } from '../../src/services/sources/registry'
import { videoPage as videos } from '../../src/services/sources/yy/search'
import { haokanVideoId } from '../../src/shared/haokan'
import { haokanSearchRows, videoPage as haokan } from '../../src/services/sources/hk/search'

const qs = requireSource('QS')
const yy = requireSource('YY')
const signal = new AbortController().signal
const fail = (code = 'ENOTFOUND') => new TypeError('fetch failed', { cause: { code } })
const trackSet = (base: number) =>
  Response.json({
    data: {
      list: Array.from({ length: 70 }, (_, i) => ({
        item_id: String(base + i),
        title: 'Track ' + i,
        author_info: { name: 'Name' },
        duration: 24
      }))
    }
  })
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  qs.clearCatalogue?.()
  yy.clearCatalogue?.()
})

it('recovers one transient resolver miss on the public index and reuses the first ordered set only for scrolling', async () => {
  let calls = 0
  vi.stubGlobal('fetch', async (raw: string) => {
    if (new URL(raw).hostname === 'api.qishui.com') return new Response('')
    calls++
    if (calls === 1) throw fail()
    return trackSet(calls * 1000)
  })
  expect((await qs.search('a', 1, signal))[0].remote?.id).toBe('2000')
  const page = await qs.search('a', 2, signal)
  expect(page[0].remote?.id).toBe('2030')
  page[0].title = 'changed'
  expect((await qs.search('a', 2, signal))[0].title).toBe('Track 30')
  expect(calls).toBe(2)
  expect((await qs.search('b', 2, signal))[0].remote?.id).toBe('3030')
  expect((await qs.search('a', 1, signal))[0].remote?.id).toBe('4000')
  qs.clearCatalogue?.()
  expect((await qs.search('a', 2, signal))[0].remote?.id).toBe('5030')
})
it('expires a page set and never serves it over a current refusal', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  let calls = 0,
    blocked = false
  vi.stubGlobal('fetch', async (raw: string) =>
    new URL(raw).hostname === 'api.qishui.com'
      ? new Response('', { status: blocked ? 403 : 200 })
      : trackSet(++calls * 1000)
  )
  await qs.search('a', 1, signal)
  blocked = true
  await expect(qs.search('a', 2, signal)).rejects.toThrow('403')
  blocked = false
  vi.advanceTimersByTime(90001)
  expect((await qs.search('a', 2, signal))[0].remote?.id).toBe('2030')
})
it.each([401, 403, 429])('does not repeat a public index HTTP %s', async (status) => {
  const read = vi.fn(async (raw: string) =>
    new URL(raw).hostname === 'api.qishui.com' ? new Response('') : new Response('', { status })
  )
  vi.stubGlobal('fetch', read)
  await expect(qs.search('q', 1, signal)).rejects.toThrow(String(status))
  expect(read).toHaveBeenCalledTimes(2)
})
it('cancels the wait between failed lookups', async () => {
  const ctrl = new AbortController()
  const read = vi.fn(async (raw: string) => {
    if (new URL(raw).hostname === 'api.qishui.com') return new Response('')
    setTimeout(() => ctrl.abort(), 10)
    throw fail('UND_ERR_SOCKET')
  })
  vi.stubGlobal('fetch', read)
  await expect(qs.search('x', 1, ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(read).toHaveBeenCalledTimes(2)
})

it('reuses a DNS miss briefly, then probes again and clears it on catalogue reset', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  let attempts = 0
  vi.stubGlobal('fetch', async (raw: string) => {
    if (new URL(raw).hostname === 'search-api.yinyuetai.com') {
      attempts++
      throw fail()
    }
    return Response.json({ code: 0, data: [] })
  })
  for (const query of ['unknown', 'another'])
    await expect(videos(query, 1, signal)).rejects.toMatchObject({ cause: { code: 'ENOTFOUND' } })
  expect(attempts).toBe(1)
  vi.advanceTimersByTime(60001)
  await expect(videos('unknown', 1, signal)).rejects.toThrow()
  expect(attempts).toBe(2)
  yy.clearCatalogue?.()
  await expect(videos('unknown', 1, signal)).rejects.toThrow()
  expect(attempts).toBe(3)
})
it('includes only exact current public playlist hits and deduplicates against channels', async () => {
  const song = (id: string, title: string) => ({ id, title, fullClip: { videoId: id, canDownload: 0 } })
  const first = song('125', 'KCON One')
  let playlists = 0
  vi.stubGlobal('fetch', async (raw: string) => {
    const u = new URL(raw)
    if (u.hostname === 'search-api.yinyuetai.com') throw fail()
    if (u.pathname.endsWith('channelVideos')) return Response.json({ code: 0, data: [first] })
    expect(u.pathname).toBe('/video/playlist/get')
    playlists++
    return Response.json({
      code: 0,
      data: {
        id: u.searchParams.get('playlistId'),
        title: 'KCON',
        privacy: playlists === 1 ? 1 : 0,
        videos: [first, song(String(playlists + 125), 'KCON Live'), song('333', 'different')]
      }
    })
  })
  const r = await videos('KCON', 1, signal)
  expect(playlists).toBe(2)
  expect(r.songs.map((t) => t.remote?.id)).toEqual(['125', '126'])
  expect(r.songs.every((t) => t.remote?.catalogueMatch && t.noDownload)).toBe(true)
})
it('never turns a renamed playlist into a matching video result', async () => {
  vi.stubGlobal('fetch', async (raw: string) => {
    const u = new URL(raw)
    if (u.hostname === 'search-api.yinyuetai.com') throw fail()
    if (u.pathname.endsWith('channelVideos')) return Response.json({ code: 0, data: [] })
    return Response.json({
      code: 0,
      data: {
        id: u.searchParams.get('playlistId'),
        privacy: 1,
        title: 'Renamed',
        videos: [{ title: 'KCON live', id: '5' }]
      }
    })
  })
  await expect(videos('KCON', 1, signal)).rejects.toMatchObject({ cause: { code: 'ENOTFOUND' } })
})
it('reads a single matching Haokan ID without forwarding pasted parameters or granting rights', async () => {
  const id = '18000000000000000001'
  const calls: string[] = []
  let meta: Record<string, unknown> = {
    id,
    title: 'Direct',
    duration: 12,
    is_pay_column: 1,
    canDownload: 1
  }
  vi.stubGlobal('fetch', async (raw: string) => {
    calls.push(raw)
    return new Response(
      JSON.stringify({ errno: 0, data: { apiData: { curVideoMeta: meta } } }).replace('"' + id + '"', id)
    )
  })
  const input = 'https://haokan.baidu.com/v?pd=wisenatural&vid=' + id + '&from=share'
  expect((await haokan(input, 1, signal)).songs).toMatchObject([
    { restricted: true, noDownload: true, remote: { id } }
  ])
  expect((await haokan(input, 2, signal)).songs).toHaveLength(0)
  for (const bad of [
    input + '&vid=2',
    input.replace('.com/', '.com.example/'),
    input.replace('https://', 'http://'),
    'vid:01'
  ]) {
    await expect(haokan(bad, 1, signal)).rejects.toThrow('id')
  }
  expect(calls).toEqual(['https://haokan.baidu.com/v?vid=' + id + '&_format=json'])
  meta = { ...meta, vid: '3' }
  await expect(haokan('vid:' + id, 1, signal)).rejects.toThrow('schema')
  meta = { id, title: 'Preview', is_preview: 1 }
  expect((await haokan('vid: ' + id, 1, signal)).songs[0].restricted).toBe(true)
})
it('uses the UTF-8 video index directly and accepts only unambiguous Haokan destinations', async () => {
  const requests: URL[] = []
  const card = (href: string) =>
    '<!-- ' +
    href +
    ' --><div class="video_list"><a class="video-title">春天 <em>风景</em></a><span class="video_play_timer">01:20</span></div>'
  const base = 'https://haokan.baidu.com/v?pd=wisenatural&vid='
  vi.stubGlobal('fetch', async (raw: string) => {
    const url = new URL(raw)
    requests.push(url)
    if (url.hostname === 'haokan.baidu.com') return Response.json({ data: { anti: true } })
    return new Response(
      card(base + '18000000000000000001') +
        card(base + '7&vid=8') +
        card('https://outside.example/v?vid=42') +
        card('https://user@haokan.baidu.com/v?vid=43')
    )
  })
  const r = await haokan('春天 风景', 1, signal)
  expect(requests.map((u) => u.hostname + u.pathname)).toEqual([
    'haokan.baidu.com/haokan/ui-search/pc/search/video',
    'www.baidu.com/sf/vsearch'
  ])
  expect(Object.fromEntries(requests[1].searchParams)).toEqual({
    pd: 'video',
    tn: 'vsearch',
    ie: 'utf-8',
    wd: '春天 风景'
  })
  expect(r.songs).toMatchObject([
    { source: 'HK', duration: 80, remote: { id: '18000000000000000001', catalogueMatch: true } }
  ])
})
it('uses only matching valid top video IDs when the public index is unavailable', async () => {
  const row = { vid: '159', title: 'Local test', author: 'Artist', duration: 20 }
  vi.stubGlobal('fetch', async (raw: string) => {
    const u = new URL(raw)
    if (raw.includes('ui-search')) return Response.json({ data: { anti: true } })
    if (u.hostname === 'www.baidu.com')
      return new Response('', { status: 301, headers: { location: 'https://example.org/' } })
    if (u.pathname === '/web/video/feed') return Response.json({ data: { response: { videos: [] } } })
    expect(u.pathname).toBe('/videoui/page/pc/toplist')
    expect(u.searchParams.has('query')).toBe(false)
    return Response.json({
      apiData: {
        response: { video: [row, row, { ...row, vid: 'bad' }, { ...row, vid: '2', title: 'irrelevant' }] }
      }
    })
  })
  const r = await haokan('LOCAL Artist', 1, signal)
  expect(r.songs).toHaveLength(1)
  expect(r.songs[0].remote).toMatchObject({ id: '159', catalogueMatch: true })
  await expect(haokan('missing', 1, signal)).rejects.toThrow('restricted')
  await expect(haokan('Local', 2, signal)).rejects.toThrow('restricted')
})

it('matches a public live channel without sending it the query or granting download', async () => {
  const calls: URL[] = []
  vi.stubGlobal('fetch', async (raw: string) => {
    const u = new URL(raw)
    if (u.hostname === 'search-api.yinyuetai.com') throw fail()
    calls.push(u)
    const live = u.searchParams.get('channelId') === '6998499728862334976'
    return Response.json({
      code: 0,
      data: live
        ? [
            { id: '42', title: 'Unique live', canDownload: 0 },
            { id: '41', title: 'Other' }
          ]
        : []
    })
  })
  const hits = await videos('Unique', 1, signal)
  expect(calls).toHaveLength(4)
  expect(calls.every((u) => !u.href.includes('Unique'))).toBe(true)
  expect(hits.songs).toMatchObject([{ noDownload: true, remote: { id: '42', catalogueMatch: true } }])
})

it('checks the public homepage only for a chart miss and requires every keyword', async () => {
  const feed: URL[] = []
  const row = { id: '8880000000000000123', title: 'Example clip', source_name: 'Owner', is_pay_column: 1 }
  vi.stubGlobal('fetch', async (raw: string) => {
    const u = new URL(raw)
    if (raw.includes('ui-search')) return Response.json({ data: { anti: true } })
    if (u.hostname === 'www.baidu.com') return new Response('', { status: 403 })
    if (u.pathname.endsWith('toplist'))
      return Response.json({ apiData: { response: { video: [{ vid: '8', title: 'chart' }] } } })
    feed.push(u)
    return Response.json({
      data: {
        response: { videos: [row, row, { ...row, id: 'x' }, { ...row, id: '11', source_name: 'Other' }] }
      }
    })
  })
  expect((await haokan('chart', 1, signal)).songs).toHaveLength(1)
  expect(feed).toHaveLength(0)
  const r = await haokan('Ｅxample owner', 1, signal)
  expect(feed.map((u) => u.pathname + u.search)).toEqual([
    '/web/video/feed?tab=recommend&act=pcFeed&pd=pc&num=30'
  ])
  expect(r.songs).toMatchObject([{ remote: { id: row.id, isPay: 1, catalogueMatch: true } }])
  await expect(haokan('absent', 1, signal)).rejects.toThrow('restricted')
  await expect(haokan('Example', 2, signal)).rejects.toThrow('restricted')
  expect(feed).toHaveLength(2)
})

it('recognizes both official Haokan link hosts and rejects lookalikes and ambiguous IDs', () => {
  const id = '8564028755979685425'
  for (const host of ['haokan.baidu.com', 'hksp.baidu.com']) {
    const url = 'https://' + host + '/v?vid=' + id
    expect(haokanVideoId(url + '&from=share')).toBe(id)
    for (const bad of [
      url + '&vid=' + id,
      url.replace(host, host + '.example'),
      url.replace(host, 'user@' + host),
      url.replace(host, host + ':8443'),
      url.replace('/v?', '/other?'),
      url.replace('https:', 'http:')
    ])
      expect(haokanVideoId(bad)).toBeUndefined()
  }
})

it('keeps Haokan search identity, duration and restrictions together', () => {
  const id = '8564028755979685425'
  const rows = haokanSearchRows([
    { vid: id, title: 'Example', source_name: 'Owner', duration: '01:05', is_preview: 1 },
    { id: '42', name: 'Second', owner: { name: 'Test' }, duration: 11, canDownload: 0 },
    { id: '3', vid: '4', title: 'Ambiguous' },
    { id: 'bad', title: 'Invalid' }
  ])
  expect(rows).toMatchObject([
    { title: 'Example', artist: 'Owner', restricted: true, noDownload: true, duration: 65, remote: { id } },
    { title: 'Second', artist: 'Test', noDownload: true, duration: 11, remote: { id: '42' } }
  ])
  expect(() => haokanSearchRows(null)).toThrow('schema')
})
