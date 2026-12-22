import { createDecipheriv } from 'node:crypto'
import { it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, realpathSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backup, decode } from '../../src/core/legacy'
import { audioLevels, preferredAudio, qualityMark } from '../../src/shared/quality'
import { recommendationTags, recommendationParam } from '../../src/shared/recommendations'
import { defaults } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'
import { Library } from '../../src/main/library/library'
import { Downloads } from '../../src/main/downloads/downloads'
import { discover } from '../../src/services/catalogue/discover'
import { qqSong } from '../../src/services/catalogue/catalogue'
import { remoteTrack } from '../../src/services/media/remote'
import { stream, lyrics, qualityLabel } from '../../src/services/online'
import { NotAvailable, resolveMedia } from '../../src/services/media/mediaSources'
vi.mock('electron', () => ({ dialog: {}, shell: {} }))
// This suite writes the literal ID3-Synthetic-Fixture-Only bytes. Model the
// writer's invalid-media result instead of launching an unbuilt metadata.js.
// Real worker round trips and module startup retries have separate coverage.
vi.mock('../../src/main/worker', () => ({ metadataTask: vi.fn(async () => []) }))
const signal = new AbortController().signal
const audio = Buffer.from('ID3-Synthetic-Fixture-Only')
const video = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypisom0000isom')])
function file(movie = false) {
  const bytes = movie ? video : audio
  return new Response(bytes, {
    headers: { 'content-type': movie ? 'video/mp4' : 'audio/mpeg', 'content-length': String(bytes.length) }
  })
}
afterEach(() => {
  vi.unstubAllGlobals()
})
it.each(audioLevels.map((v, i) => ({ v, i })))(
  'round trips Java audio quality $i without conflating preference and download',
  ({ v, i }) => {
    const downloadQuality = audioLevels[6 - i]
    const p = { ...defaults }
    update(p, { playQuality: v, downloadQuality, preferLossless: true })
    expect(p).toMatchObject({ playQuality: v, downloadQuality, preferLossless: true })
    update(p, { playQuality: 'invalid', downloadQuality: 500000 })
    expect(preferredAudio(p)).toBe(i < 3 ? 999000 : v)
    const raw = backup([], {}, {}, [], p)
    expect(JSON.parse(raw)).toMatchObject({ audioPlayQuality: i, audioDownQuality: 6 - i })
    expect(decode(Buffer.from(raw), false).prefs).toMatchObject({
      playQuality: v,
      downloadQuality,
      preferLossless: true
    })
  }
)
it.each([
  ['lossless', 16, 44100, 'sq'],
  ['lossless', 24, 96000, 'hr'],
  ['hires', 24, 96000, 'hr'],
  ['sky', 24, 96000, 'atmosphere'],
  ['jymaster', 24, 96000, 'master']
] as const)(
  'badges follow the returned %s stream at %i bits and %i Hz',
  async (level, depth, rate, tier) => {
    const [t] = remoteTrack('NC', 441, 'sample', 'artist')
    const flac = Buffer.alloc(42)
    flac.write('fLaC')
    flac[4] = 0x80
    flac[7] = 34
    flac.writeUInt32BE(rate * 4096 + (1 << 9) + (depth - 1) * 16, 18)
    vi.stubGlobal('fetch', async (input: string) => {
      if (new URL(input).pathname.includes('player/url'))
        return Response.json({
          data: [
            {
              id: 441,
              type: 'flac',
              code: 200,
              url: 'https://cdn.music.126.net/mock.flac',
              freeTrialInfo: null,
              level
            }
          ]
        })
      const split = new ReadableStream({
        start(controller) {
          controller.enqueue(flac.subarray(0, 12))
          controller.enqueue(flac.subarray(12))
          controller.close()
        }
      })
      return new Response(split, { headers: { 'content-type': 'audio/flac' } })
    })
    const res = await stream(t, null, signal, 'master', 'play', true)
    expect(qualityMark(t, qualityLabel(t, res))).toBe(tier)
    expect(Buffer.from(await res.arrayBuffer())).toEqual(flac)
  }
)
it('negotiates distinct enhanced tiers and never carries playback grants over to downloads', async () => {
  const [t] = remoteTrack('NC', 441, 'sample', 'artist')
  const levels: string[] = []
  let extra = {}
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    if (!url.pathname.includes('player/url')) return file()
    expect(url.pathname).toBe('/eapi/song/enhance/player/url/v1')
    const decipher = createDecipheriv('aes-128-ecb', 'e82ckenh8dichen8', null)
    const raw = Buffer.concat([
      decipher.update(Buffer.from(String(init.body).slice(7), 'hex')),
      decipher.final()
    ]).toString()
    const [path, payload] = raw.split('-36cd479b6b5-')
    expect(path).toBe('/api/song/enhance/player/url/v1')
    expect(JSON.parse(payload)).toMatchObject({ ids: "['441']", encodeType: 'flac', immerseType: 'c51' })
    levels.push(JSON.parse(payload).level)
    return Response.json({
      data: [
        {
          id: 441,
          type: 'mp3',
          code: 200,
          url: 'https://cdn.music.126.net/mock.mp3',
          freeTrialInfo: null,
          ...extra
        }
      ]
    })
  })
  for (const q of audioLevels) for (let j = 0; j < 2; j++) await stream(t, null, signal, q, 'play', true)
  expect(levels).toEqual(['standard', 'exhigh', 'exhigh', 'lossless', 'hires', 'sky', 'jymaster'])
  for (extra of [
    { canDownload: 0 },
    { id: 552 },
    { isTrial: 1 },
    { freeTrialInfo: { start: 0, end: 10 } }
  ]) {
    await expect(stream(t, null, signal, 'master', 'download', true)).rejects.toBeInstanceOf(NotAvailable)
  }
})
const qqPayload = (purl: string, canDownload?: number) => ({
  code: 0,
  req: { code: 0, data: { sip: ['https://a.qqmusic.qq.com/'], midurlinfo: [{ purl, canDownload }] } }
})
it('requests QQ music files by media_mid and Migu enhanced tone flag', async () => {
  const names: string[] = []
  const [t] = qqSong({ mid: 'songMid', file: { media_mid: 'fileMid' }, title: 'sample', singer: [] })
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    if (url.host === 'u.y.qq.com') {
      expect(init.method).toBe('POST')
      names.push(JSON.parse(String(init.body)).req.param.filename[0])
      return Response.json(qqPayload('test.mp3'))
    }
    if (url.pathname.includes('resourceinfo'))
      return Response.json({ resource: [{ contentId: '123', vipType: 0, canDownload: 1 }] })
    names.push(url.searchParams.get('toneFlag')!)
    return Response.json({
      code: '000000',
      data: { url: 'https://cdn.migu.cn/test.mp3', song: { copyrightId: '123' } }
    })
  })
  for (const q of [128000, 320000, 999000]) await resolveMedia(t, signal, q, 'play')
  const [mg] = remoteTrack('MG', '123', 'sample', 'artist')
  for (const q of [128000, 192000, 999000, 'hires'] as const) await resolveMedia(mg, signal, q, 'download')
  expect(names).toEqual(['M500fileMid.mp3', 'M800fileMid.mp3', 'F000fileMid.flac', 'PQ', 'HQ', 'SQ', 'ZQ'])
})
it('uses only matching public chart entries when the Bilibili menu is missing', async () => {
  let status = 404
  const requests: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    requests.push(url.pathname)
    if (url.pathname.endsWith('of-menu')) return new Response(null, { status })
    if (url.pathname.endsWith('menu/rank'))
      return Response.json({
        data: {
          data: [
            { menuId: 78, audios: [{ id: 666 }] },
            { menuId: 77, title: 'chart', audios: [{ id: 440 }, { id: 441 }, { id: 442 }, { id: 443 }] }
          ]
        }
      })
    if (url.pathname.endsWith('song/lyric')) return Response.json({ code: 0, data: '[00:01.00]词' })
    const id = Number(url.searchParams.get('sid'))
    return Response.json({ data: { id: id === 441 ? 999 : id, title: 'song', limit: id === 442 ? 1 : 0 } })
  })
  const result = await discover('playlistId', '77', 1, signal, 'BI')
  expect(result.songs).toHaveLength(1)
  expect(result.songs[0].remote).toMatchObject({ id: '440', catalogueMatch: true })
  expect(result.more).toBe(false)
  expect(requests).toHaveLength(6)
  expect(requests[1]).toBe('/audio/music-service-c/h5/menus/77')
  expect((await lyrics(result.songs[0], signal))?.lyric).toContain('词')
  await expect(stream(result.songs[0], null, signal, 128000, 'download')).rejects.toBeInstanceOf(
    NotAvailable
  )
  await expect(discover('playlistId', '77', 2, signal, 'BI')).rejects.toThrow('404')
  status = 403
  await expect(discover('playlistId', '77', 1, signal, 'BI')).rejects.toThrow('403')
  expect(requests.filter((t) => t.endsWith('menu/rank'))).toHaveLength(1)
})
it('keeps Java category parameters and private album cursors separate', async () => {
  expect(recommendationTags('DT', 'newAlbum')).toContain('家居生活 - 客厅')
  expect(recommendationParam('DT', 'newAlbum', '家居生活 - 客厅')).toBe('家居生活_客厅')
  expect(recommendationTags('ALL', 'mvTop')).toContain('音乐')
  const after: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    after.push(url.searchParams.get('after_id')!)
    const photo = { path: 'https://a-ho-img.dtstatic.com/fixture.jpg' }
    return Response.json({
      status: 1,
      data: {
        after: '[1234]',
        more: 1,
        object_list: [{ photo }, { photo }, { photo: { path: 'https://example.org/fake.jpg' } }]
      }
    })
  })
  for (const [album, page] of [
    ['9701', 1],
    ['9701', 2],
    ['9702', 1]
  ] as const) {
    const res = await discover('albumId', album, page, signal, 'DT')
    expect(res.photos).toHaveLength(1)
    expect(res.more).toBe(page === 1)
  }
  expect(after).toEqual(['', '[1234]', ''])
})
it('separates poster and still pages, excluding unrelated images', async () => {
  const types: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    types.push(url.searchParams.get('type')!)
    return new Response(
      '<span class="count">共 45 张</span><ul class="poster-col3"><li class="cover"><img alt="example" src="https://img1.doubanio.com/view/photo/m/public/p1.jpg"><img src="https://example.org/untrusted.png"></li></ul>'
    )
  })
  for (const kind of ['radioId', 'radioPostersId'] as const) {
    const res = await discover(kind, '1234', 1, signal, 'DB')
    expect(res.photos).toEqual([
      { title: 'example', src: 'https://img1.doubanio.com/view/photo/l/public/p1.jpg' }
    ])
    expect(res.more).toBe(true)
  }
  expect(types).toEqual(['S', 'R'])
})
const hosts = {
  QQ: 'a.qqmusic.qq.com',
  MG: 'cdn.migu.cn',
  KW: 'cdn.kuwo.cn',
  QI: 'cdn.91q.com',
  ME: 'static.missevan.com',
  XM: 'a.xmcdn.com',
  FS: 'cdn.kugou.com',
  FA: 'www.chatcyf.com',
  BI: 'cdn.bilivideo.com',
  HK: 'cdn.bdstatic.com',
  YY: 'cdn.yinyuetai.com'
}
it.each(Object.entries(hosts))('publishes a complete synthetic download via %s', async (site, host) => {
  const movie = ['BI', 'HK', 'YY'].includes(site)
  const url = 'https://' + host + '/test.' + (movie ? 'mp4' : 'mp3')
  const [t] = remoteTrack(
    site,
    site === 'FS' ? 'yc_123' : site === 'BI' ? 'BV1234' : '123',
    'sample',
    'artist',
    '',
    0,
    movie
  )
  if (site === 'FA') t.remote!.url = url
  vi.stubGlobal('fetch', async (input: string) => {
    const href = String(input)
    if (href === url) return file(movie)
    if (site === 'QQ' && href.includes('get_song_detail_yqq')) {
      const detail = JSON.parse(new URL(href).searchParams.get('data')!).req
      expect(detail.param).toEqual({ song_id: 123 })
      const track = { id: 123, mid: 'sampleMid', file: { media_mid: 'sampleFileMid' } }
      return Response.json({ code: 0, req: { code: 0, data: { track_info: track } } })
    }
    if (site === 'MG' && href.includes('resourceinfo'))
      return Response.json({ resource: [{ contentId: '123', vipType: 0, canDownload: 1 }] })
    if (site === 'BI' && href.endsWith('/nav'))
      return Response.json({
        data: {
          wbi_img: {
            img_url: 'https://i0.hdslb.com/bfs/wbi/' + 'a'.repeat(32) + '.png',
            sub_url: 'https://i0.hdslb.com/bfs/wbi/' + 'b'.repeat(32) + '.png'
          }
        }
      })
    if (site === 'BI' && href.includes('/view?'))
      return Response.json({ data: { cid: 123, rights: { download: 1 } } })
    const payload: Record<string, unknown> = {
      QQ: qqPayload('test.mp3', 1),
      MG: { code: '000000', data: { url, song: { copyrightId: '123' } } },
      KW: { data: { url, bitrate: 320, canDownload: 1 } },
      QI: { errno: 22000, data: { path: url, isVip: 0, canDownload: 1 } },
      ME: { info: { sound: { download: 1, soundurl: url } } },
      XM: { ret: 200, data: { src: url, canDownload: 1 } },
      FS: { data: { squrl: url, lqurl: url, canDownload: 1 } },
      BI: { data: { durl: [{ url }] } },
      HK: { data: { apiData: { curVideoMeta: { canDownload: 1, clarityUrl: [{ key: 'hd', url }] } } } },
      YY: {
        data: {
          canDownload: 1,
          fullClip: {
            urls: [
              { url, streamType: 1 },
              { url, streamType: 2 }
            ]
          }
        }
      }
    }
    return Response.json(payload[site])
  })
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), '轻音 合成样本 ')))
  const lib = new Library(dir)
  lib.folder = dir
  lib.s.prefs.downloadLyrics = false
  lib.s.prefs.downloadSwitch = false
  lib.add([t])
  const d = new Downloads(lib, () => {})
  try {
    d.add(t.id)
    await vi.waitFor(() => expect(d.running.size).toBe(0), { timeout: 4000, interval: 25 })
    const content = movie ? video : audio
    if (!movie) expect(lib.s.jobs[0].tagWarning).toBe(true)
    expect(lib.s.jobs[0]).toMatchObject({ actualSource: site, bytes: content.length, state: '已完成' })
    expect(readFileSync(lib.published[t.id])).toEqual(content)
  } finally {
    if (!d.running.size) rmSync(dir, { recursive: true, force: true })
  }
})
it.each([
  { ret: 401, data: {} },
  { ret: 200, data: { isPaid: 1 } },
  { ret: 200, data: { isTrial: true } },
  { ret: 200, data: { canDownload: false } }
])('declines blocked XM media before fetching any bytes', async (reply) => {
  const [t] = remoteTrack('XM', 22, 'test', 'a')
  const fetch = vi.fn(async () =>
    Response.json({ ...reply, data: { src: 'https://cdn.xmcdn.com/test.mp3', ...reply.data } })
  )
  vi.stubGlobal('fetch', fetch)
  await expect(stream(t, null, signal, 128000, 'download')).rejects.toBeInstanceOf(NotAvailable)
  expect(fetch).toHaveBeenCalledOnce()
})
it('uses only the Java 5sing route and page, with one result per song and no action links', async () => {
  const urls: URL[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    urls.push(new URL(input))
    return new Response(
      '<dl><dd class="l_info"><h3><a href="/fc/19.html">试唱样本</a></h3><p class="m_z"><a href="http://5sing.kugou.com/18">音乐人：甲</a></p><a href="/fc/19.html">试听</a><a href="/fc/20.html">下载</a><a href="https://malicious.invalid/fc/31.html">乙</a></dd></dl>'
    )
  })
  const x = await discover('new', '翻唱 - 候选推荐', 3, signal, 'FS')
  const pages = urls.filter((u) => u.href !== 'https://5sing.kugou.com/yc/list')
  expect(pages).toHaveLength(1)
  expect(pages[0].pathname).toBe('/fc/list')
  expect(pages[0].searchParams.get('t')).toBe('2')
  expect(pages[0].searchParams.get('p')).toBe('3')
  expect(x.songs).toHaveLength(1)
  expect(x.songs[0]).toMatchObject({ artist: '甲', title: '试唱样本', remote: { id: 'fc_19' } })
})
it('handles 5sing transport failures, labels exact catalogue hits and raises unmatched failures', async () => {
  const { querySource } = await import('../../src/services/providers')
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    if (url.hostname === 'search.5sing.kugou.com')
      throw new TypeError('fetch failed', { cause: { code: 'ERR_TLS_CERT_ALTNAME_INVALID' } })
    if (url.origin !== 'https://5sing.kugou.com') throw Error('route')
    return new Response('<dl><a href="/yc/17.html">样本曲</a><a href="/yc/18.html">无关</a></dl>')
  })
  const tracks = await querySource('FS', '样本', 1, signal)
  expect(tracks).toHaveLength(1)
  expect(tracks[0].remote).toMatchObject({ catalogueMatch: true, id: 'yc_17' })
  await expect(querySource('FS', '没有结果', 1, signal)).rejects.toThrow('fetch failed')
})
it('restores only exact MG album IDs, excluding unrelated songs by the same artist', async () => {
  vi.stubGlobal('fetch', async (input: string) => {
    if (input.includes('column-info'))
      return Response.json({
        code: '000000',
        data: {
          columnInfo: {
            contents: [
              { relationType: 4003, objectInfo: { albumId: '880009', singerId: '811|812', title: '专辑' } }
            ]
          }
        }
      })
    if (input.includes('resourceinfo')) return Response.json({ code: '000000', resource: [] })
    return Response.json({
      code: '000000',
      data: {
        contents: [
          { copyrightId: '1', songName: '甲', albumId: 880009 },
          { copyrightId: '2', songName: '乙', albumId: 880008 }
        ]
      }
    })
  })
  await discover('newAlbum', '', 1, signal, 'MG')
  const page = await discover('albumId', '880009', 1, signal, 'MG')
  expect(page.songs).toHaveLength(1)
  expect(page.songs[0]).toMatchObject({ title: '甲', remote: { catalogueMatch: true } })
})
it('discovers XM rank identifiers from public metadata and paginates the selected list', async () => {
  const ids = Array.from({ length: 32 }, (_, i) => ({ id: i + 1, albumTitle: '节目' + (i + 1) }))
  const urls: URL[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    urls.push(u)
    if (u.pathname.endsWith('/cluster'))
      return Response.json({
        ret: 200,
        data: {
          clusterType: [
            {
              rankType: 2,
              rankClusterTypeId: 14,
              rankClusterTypeTitle: '新品榜',
              rankClusterCategories: [
                { rankClusterTitle: '有声书', rankClusterId: 110 },
                { rankClusterTitle: '无效', rankClusterId: '1&evil=1' }
              ]
            }
          ]
        }
      })
    if (u.pathname.endsWith('/allCategoryInfo'))
      return Response.json({
        ret: 200,
        data: [
          {
            categories: [
              {
                displayName: '音乐',
                pinyin: 'yinyue',
                subcategories: [{ displayValue: '流行', code: 'pop' }]
              }
            ]
          }
        ]
      })
    return Response.json({ ret: 200, data: { rankList: [{ albums: ids }] } })
  })
  const page = await discover('hotRadio', '新品榜 - 有声书', 2, signal, 'XM')
  expect(page.categories).toEqual(['新品榜 - 有声书', '分类 - 音乐', '音乐 - 流行'])
  expect(page.items.map((t) => t.id)).toEqual(['31', '32'])
  expect(page.more).toBe(false)
  expect(urls.at(-1)?.search).toBe('?typeId=14&clusterId=110')
})
