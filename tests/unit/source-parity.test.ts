import { it, expect, vi, afterEach } from 'vitest'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Library } from '../../src/main/library/library'
import { Downloads } from '../../src/main/downloads/downloads'
import { parseForum } from '../../src/services/catalogue/forum'
import { discover } from '../../src/services/catalogue/discover'
import { remoteTrack, auxiliary, querySource } from '../../src/services/providers'
import { stream, deliveredSource } from '../../src/services/online'
import { resolveMedia, NotAvailable } from '../../src/services/media/mediaSources'
import { recommendationTags, recommendationParam } from '../../src/shared/recommendations'
vi.mock('electron', () => ({ dialog: {}, shell: {} }))
// This suite writes the literal ID3-Synthetic-Fixture-Only bytes. Model the
// writer's invalid-media result instead of launching an unbuilt metadata.js.
// Real worker round trips and module startup retries have separate coverage.
vi.mock('../../src/main/worker', () => ({ metadataTask: vi.fn(async () => []) }))
afterEach(() => {
  vi.unstubAllGlobals()
})
const sig = () => AbortSignal.timeout(5000)
const track = (site: string, id = '43', video = false) =>
  remoteTrack(site, id, '样本', '作者', '专辑', 30, video)[0]
const embedded = '<div class="abc-splayer-player" data-type="kuwo" data-href="401"></div>'

it('requires an explicit provider and exact ID, ignores scripts, unrelated anchors and cross-site audio', () => {
  expect(parseForum(embedded, 'HF').player).toEqual({ source: 'KW', id: '401' })
  expect(
    parseForum("<script>var musicTags=[{id:1234567890123456789,type:'netease'}];</script>", 'GG').player
  ).toEqual({ source: 'NC', id: '1234567890123456789' })
  expect(
    parseForum(
      '<a href="?tid=11"></a><script>musicTags=[{id:alert(1),type:"kuwo"}];</script><audio src="https://gggmusic.com.example.org/x.mp3">',
      'GG'
    )
  ).toEqual({ forbidDownload: false, direct: undefined })
  expect(parseForum('<audio src="https://user@www.hifiti.net/x.mp3">', 'HF').direct).toBeUndefined()
  expect(parseForum('<audio controlsList="nodownload" src="/own.mp3">', 'HF')).toMatchObject({
    direct: 'https://www.hifiti.net/own.mp3',
    forbidDownload: true
  })
  expect(
    parseForum(
      '<article class="abc-thread-content"><h5>歌词</h5><p>行一<br>行二<a>广告</a></p><h5>链接</h5><p>其他</p></article>',
      'HF'
    ).lyrics
  ).toBe('行一\n行二')
  expect(() => parseForum('请完成验证', 'GG')).toThrow('restricted')
})

it.each(['HF', 'GG'])(
  'verifies the embedded %s recording independently of the lyrics catalogue',
  async (source) => {
    const dir = realpathSync.native(mkdtempSync(join(tmpdir(), '轻音 来源回归 ')))
    const lib = new Library(dir)
    lib.folder = dir
    lib.s.prefs.downloadLyrics = false
    lib.s.prefs.downloadSwitch = false
    const d = new Downloads(lib, () => {})
    const t = track(source)
    lib.add([t])
    const bytes = Buffer.from('ID3-Synthetic-Fixture-Only')
    let refused = false,
      boundId = 401,
      requests = 0,
      pages = 0,
      info = 0
    vi.stubGlobal('fetch', async (input: URL | string) => {
      const u = new URL(input)
      if (['www.hifiti.net', 'www.gggmusic.com'].includes(u.hostname)) {
        pages++
        return new Response(embedded)
      }
      if (u.hostname === 'm.kuwo.cn') {
        info++
        return Response.json({ data: { songinfo: { id: boundId, isdownload: 0 } } })
      }
      if (u.hostname === 'mobi.kuwo.cn' && u.searchParams.get('rid') === '401')
        return Response.json({
          data: { url: 'https://cdn.kuwo.cn/fixture.mp3', duration: 30, canDownload: !refused }
        })
      if (u.hostname !== 'cdn.kuwo.cn') throw Error('unexpected provider')
      requests++
      return new Response(bytes, {
        headers: { 'content-type': 'audio/mpeg', 'content-length': String(bytes.length) }
      })
    })
    const r = await stream(t, null, sig(), 128000, 'play', true)
    expect(deliveredSource(t, r)).toBe('KW')
    await r.body?.cancel()
    d.add(t.id)
    await vi.waitFor(() => expect(d.running.size).toBe(0))
    expect(lib.s.jobs[0]).toMatchObject({
      actualSource: 'KW',
      tagWarning: true,
      trackId: t.id,
      bytes: bytes.length,
      state: '已完成'
    })
    expect(readFileSync(lib.published[lib.s.jobs[0].id])).toEqual(bytes)
    expect(t.source).toBe(source)
    boundId = 402
    await expect(stream(t, null, sig(), 128000, 'download', true)).rejects.toThrow(NotAvailable)
    refused = true
    boundId = 401
    await expect(stream(t, null, sig(), 128000, 'download', true)).rejects.toMatchObject({
      detail: 'audio-download'
    })
    expect([pages, info, requests]).toEqual([4, 2, 2])
    expect(readdirSync(dir).some((s) => s.endsWith('.part'))).toBe(false)
  }
)

it('maps MG category names, preserves large IDs and ignores non-song modules in artist works', async () => {
  const f = vi.fn(async (url: string) => {
    if (url.includes('singer-index'))
      return Response.json({
        code: '000000',
        data: { contents: Array.from({ length: 31 }, (_, i) => ({ resId: i + 1, txt: '艺术家' })) }
      })
    return Response.json({
      code: '000000',
      data: {
        contents: [
          { contents: [{ txt: '广告' }] },
          {
            contents: [
              {
                songItem: {
                  copyrightId: '60000000001',
                  contentId: '600913000007163490',
                  songName: '作品',
                  singerList: [{ singerName: '歌手' }],
                  duration: '03:21'
                }
              }
            ]
          }
        ]
      }
    })
  })
  vi.stubGlobal('fetch', f)
  const people = await discover('singers', '欧美女', 2, sig(), 'MG')
  expect(people.items.map((t) => t.id)).toEqual(['31'])
  expect(people.more).toBe(false)
  expect(f.mock.calls[0][0]).toContain('tab=oumei-nv')
  const works = await discover('artistId', '31', 1, sig(), 'MG')
  expect(works.songs).toHaveLength(1)
  expect(works.songs[0]).toMatchObject({
    title: '作品',
    artist: '歌手',
    duration: 201,
    remote: { id: '60000000001', contentId: '600913000007163490' }
  })
  expect(recommendationParam('MG', 'singers', '&fake=1')).toBe('huayu-nan')
  expect(recommendationTags('ALL', 'singers')).toContain('日韩组合')
})

it('keeps NC albums when KG fails for the shared Chinese category, then paginates new songs', async () => {
  const f = vi.fn(async (url: string) => {
    const host = new URL(url).hostname
    if (host.endsWith('.kugou.com')) return new Response(null, { status: 503 })
    if (url.includes('new/songs'))
      return Response.json({
        code: 200,
        data: Array.from({ length: 31 }, (_, i) => ({
          id: i + 1,
          name: '歌曲' + i,
          artists: [{ name: '示例' }]
        }))
      })
    return Response.json({ code: 200, albums: [{ id: 33, name: '新专辑' }] })
  })
  vi.stubGlobal('fetch', f)
  const albums = await discover('newAlbum', '华语', 1, sig(), 'ALL')
  expect(albums.items.map((x) => x.name)).toEqual(['新专辑'])
  expect(albums.failed).toEqual(['KG'])
  // DB may load its tag directory. It must not receive an album request
  // when its directory supplied no matching category.
  const queries = f.mock.calls
    .map(([url]) => new URL(url))
    .filter((u) => u.href !== 'https://music.douban.com/tag/')
  expect(
    new Set(queries.map((u) => (u.hostname.endsWith('.kugou.com') ? 'kugou.com' : u.hostname)))
  ).toEqual(new Set(['music.163.com', 'kugou.com']))
  expect(queries.some((u) => u.hostname === 'music.163.com' && u.searchParams.get('area') === 'ZH')).toBe(
    true
  )
  f.mockClear()
  const hits = await discover('new', '日本', 2, sig(), 'NC')
  expect(hits.songs.map((t) => t.title)).toEqual(['歌曲30'])
  expect(hits.more).toBe(false)
  expect(f.mock.calls).toHaveLength(1)
  expect(f.mock.calls[0][0]).toContain('areaId=8')
})

it('follows only the current YY search cursor with full precision', async () => {
  const cursors: string[] = []
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    const query = JSON.parse(String(init.body))
    cursors.push(query.sinceId)
    return Response.json({
      data: [
        {
          id: query.sinceId === '0' ? '900000000000000001' : '900000000000000002',
          title: 'MV',
          fullClip: { duration: 60 }
        }
      ]
    })
  })
  const page = await auxiliary('YY', '样本甲', 2, sig())
  await auxiliary('YY', '样本乙', 1, sig())
  expect(cursors).toEqual(['0', '900000000000000001', '0'])
  expect(page[0]).toMatchObject({ video: true, duration: 60, remote: { id: '900000000000000002' } })
})

it('honours QI and YY resolution ceilings and download permission', async () => {
  let payload: unknown
  vi.stubGlobal('fetch', async () => Response.json({ data: payload }))
  payload = [
    {
      canDownload: 1,
      allRate: [
        { resolution: 'r2k', path: 'https://cdn.91q.com/high.mp4' },
        { resolution: 'r720', path: 'https://cdn.91q.com/low.mp4' }
      ]
    }
  ]
  const qi = track('QI', 'v123', true)
  expect(await resolveMedia(qi, sig(), 1440, 'download')).toContain('high.mp4')
  expect(await resolveMedia(qi, sig(), 1080, 'play')).toContain('low.mp4')
  payload = {
    fullClip: {
      duration: 30,
      urls: [
        { streamType: 1, url: 'https://cdn.yinyuetai.com/high.mp4' },
        { streamType: 2, url: 'https://cdn.yinyuetai.com/low.mp4' }
      ]
    }
  }
  const yy = track('YY', '44', true)
  expect(await resolveMedia(yy, sig(), 720, 'play')).toContain('low.mp4')
  expect(await resolveMedia(yy, sig(), 1080, 'play')).toContain('high.mp4')
  await expect(resolveMedia(yy, sig(), 1080, 'download')).rejects.toThrow(NotAvailable)
})
it.each([
  { isVip: 1 },
  { isTrial: 1 },
  { isDrm: true },
  { duration: 10 },
  { trail_audio_info: { path: 'https://cdn.91q.com/a.mp3' } }
])('rejects incomplete, encrypted or paid QI audio %j', async (flags) => {
  vi.stubGlobal('fetch', async () =>
    Response.json({ errno: 22000, data: { path: 'https://cdn.91q.com/a.mp3', isVip: 0, ...flags } })
  )
  await expect(resolveMedia(track('QI'), sig(), 128000, 'play')).rejects.toThrow(NotAvailable)
})
it('honours 5sing quality, falls back to HQ, and rejects forbidden downloads', async () => {
  let data: Record<string, unknown> = {
    squrl: 'https://cdn.kugou.com/a.flac',
    hqurl: 'https://cdn.kugou.com/b.mp3',
    lqurl: 'https://cdn.kugou.com/c.mp3'
  }
  const files: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.hostname === 'service.5sing.kugou.com') return Response.json({ data })
    files.push(u.pathname)
    return new Response('ID3', { headers: { 'content-type': 'audio/mpeg' } })
  })
  for (const q of [128000, 192000, 320000, 999000]) {
    await (await stream(track('FS', 'yc_123'), null, sig(), q)).body?.cancel()
    if (files.length === 3) delete data.squrl
  }
  data = { ...data, canDownload: 0 }
  await expect(stream(track('FS', 'yc_123'), null, sig(), 128000, 'download')).rejects.toThrow(NotAvailable)
  expect(files).toEqual(['/c.mp3', '/b.mp3', '/a.flac', '/b.mp3'])
})
it('indexes exact MG directory entries, labels the limited scope and never invents a song ID', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('jadeite.')) return new Response(null, { status: 403 })
    if (url.includes('singer-index'))
      return Response.json({ code: '000000', data: { contents: [{ resId: '4112', txt: '星河作曲家' }] } })
    if (url.includes('singer/song'))
      return Response.json({
        code: '000000',
        list: [{ copyrightId: '123456', songName: '回归样本甲', singer: '星河作曲家' }]
      })
    return Response.json({ code: '000000', data: { contents: [] } })
  })
  const matches = await querySource('MG', '回归样本甲', 1, sig())
  expect(matches).toHaveLength(1)
  expect(matches[0]).toMatchObject({ source: 'MG', remote: { id: '123456', catalogueMatch: true } })
  expect((await discover('artist', '星河作曲家', 1, sig(), 'MG')).items[0]).toMatchObject({
    catalogueMatch: true,
    id: '4112'
  })
  await expect(querySource('MG', '不存在的测试曲目', 1, sig())).rejects.toThrow('HTTP 403')
})
it('uses the artist-specific QS cursor and distinguishes a valid empty page from corrupted data', async () => {
  const params: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    params.push(new URL(url).searchParams.get('cursor')!)
    if (url.includes('artists/9100/')) return Response.json({})
    if (url.includes('cursor=0'))
      return Response.json({ has_more: true, tracks: [{ id: 91, name: '第 1 首' }], next_cursor: '10' })
    return Response.json({ next_cursor: '12', status_info: {} })
  })
  expect((await discover('artistId', '9901', 1, sig(), 'QS')).more).toBe(true)
  expect(await discover('artistId', '9901', 2, sig(), 'QS')).toMatchObject({ songs: [], more: false })
  await expect(discover('artistId', '9100', 2, sig(), 'QS')).rejects.toThrow('schema')
  expect(params).toEqual(['0', '10', '30'])
})
