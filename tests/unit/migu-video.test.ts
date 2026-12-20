import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { miguResource } from '../../src/services/catalogue/miguInfo'
import { miguTrack } from '../../src/services/sources/mg/songs'
import { miguVideos } from '../../src/services/sources/mg/video'
import mg from '../../src/services/sources/mg'
import { linkedVideo } from '../../src/services/media/mvDetails'
import { boundMv } from '../../src/services/media/mvBinding'
import { resolveMedia } from '../../src/services/media/mediaSources'
import { qiVideo, qiParts, releaseVideos } from '../../src/services/media/qiVideo'

const signal = () => new AbortController().signal
const id = '600906000000423829',
  other = '600906000000396099',
  copyrightId = '600547Y0514'
const child = {
  id,
  resourceType: 'D',
  copyrightId,
  playNum: '180',
  mvPicUrl: [{ img: '/data/oss/mv.jpg' }]
}
const group = {
  id: '1140505426',
  name: '录音',
  singers: [{ id: '112', name: '歌手' }],
  albums: [{ name: '专辑', id: '77' }],
  mvDuration: '03:08',
  mvList: [child]
}
const video = () => miguVideos({ result: [group] }, 1).songs[0]
const format = {
  resourceType: 'D',
  fileType: 'mp4',
  size: '34567',
  url: '/vod/movie.mp4?part=one&test=two'
}
const detail = {
  copyright: '1',
  resourceType: 'D',
  copyrightId,
  contentId: id,
  songName: '演出',
  singer: '歌手',
  singerId: '112',
  migumvDuration: '00:03:08',
  aspectRatio: '16:9',
  opNumItem: { playNum: 987 },
  imgs: child.mvPicUrl,
  rateFormats: [
    { ...format, format: '050019', formatType: 'PQ' },
    { ...format, format: '050012', formatType: 'HQ' },
    { ...format, format: '050015', formatType: 'SQ' }
  ]
}
const url = 'https://freevod.nf.migu.cn/vod/test.m3u8'
const reply = {
  code: '000000',
  playUrl: url.replace('https:', 'http:').replace('.cn/', '.cn:8080/'),
  order: '0',
  allowtimes: '0'
}
const manifest = (file = 'seg-1-v1-a1.ts', duration = 188) =>
  [
    '#EXTM3U',
    '#EXT-X-TARGETDURATION:' + duration,
    '#EXTINF:' + duration + ',',
    file,
    '#EXT-X-ENDLIST',
    ''
  ].join('\n')
const install = (patch = {}, access = {}, playlist = manifest(), sq?: object) => {
  const urls: URL[] = []
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const u = new URL(input)
    urls.push(u)
    if (u.pathname.endsWith('resourceinfo.do'))
      return Response.json({ code: '000000', resource: [{ ...detail, ...patch }] })
    if (u.pathname.endsWith('mvplayinfo.do')) {
      if (sq && u.searchParams.get('format') === '050015') return Response.json(sq)
      return Response.json({ ...reply, ...access })
    }
    if (u.href === url) return new Response(playlist)
    if (u.href === 'https://freevod.nf.migu.cn/vod/seg-1-v1-a1.ts')
      return new Response(new Uint8Array(188).fill(0x47), { headers: { 'content-type': 'video/mp2t' } })
    throw Error('unexpected host')
  })
  return urls
}
afterEach(() => {
  vi.unstubAllGlobals()
  releaseVideos()
})
it('paginates MV groups by content ID, discards unrelated songs and preserves editions', async () => {
  const mvList = [
    child,
    child,
    { ...child, id: other, copyrightId: 'B' },
    { ...child, resourceType: '2', id: '600906000000389839' },
    { ...child, id: '1140505426' }
  ]
  vi.stubGlobal('fetch', async (input: string) => {
    const params = new URL(input).searchParams
    expect(JSON.parse(params.get('searchSwitch')!)).toMatchObject({ mvSong: 1, song: 0 })
    expect(params.get('pageNo')).toBe('2')
    // Preserve an unquoted 18-digit ID exactly as sent on the wire.
    const raw = JSON.stringify({
      resultNum: 999,
      mvSongResultData: { result: [{ ...group, mvList, relatedSongs: [child] }], totalCount: '31' }
    })
    return new Response(raw.replace(JSON.stringify(id), id))
  })
  const v = await discover('mv', '歌曲', 2, signal(), 'MG')
  expect(v).toMatchObject({
    more: false,
    total: 31,
    songs: [
      {
        video: true,
        duration: 188,
        remote: { id, copyrightId, playCount: 180, releaseId: '77', credits: group.singers }
      },
      { remote: { id: other } }
    ]
  })
  expect(v.songs[0].id).not.toBe(v.songs[1].id)
  // Once a consumer has already rounded it into a JS number, reject it.
  const rounded = { ...group, mvList: [{ ...child, id: Number(id) }] }
  expect(miguVideos({ result: [rounded] }, 1).songs).toHaveLength(0)
})

it('keeps artist videos separate from albums, follows only the pagination flag', async () => {
  vi.stubGlobal('fetch', async (input: string) => {
    expect(new URL(input).pathname).toContain('/singer/mv/')
    return Response.json({
      code: '000000',
      data: {
        header: { nextPageUrl: 'https://example.org' },
        contents: [
          { resType: 'D', resId: id, txt: '录音', txt2: '歌手', txt3: '1.5万', txt4: '00:03:08' },
          { resType: '2', resId: other, txt: '错误' }
        ]
      }
    })
  })
  expect(await discover('artistVideosId', '112', 2, signal(), 'MG')).toMatchObject({
    more: true,
    songs: [{ video: true, duration: 188, remote: { id, playCount: 15000 } }]
  })
})

it('checks the explicit song-to-video link and selects the anonymous rendition by requested quality', async () => {
  const urls = install()
  const [song] = miguTrack({
    copyrightId: 'abc',
    songName: '音频',
    relatedSongs: [{ resourceType: 'D', productId: id }]
  })
  expect(boundMv(song)).toBe(id)
  expect(boundMv({ ...song, remote: { mvId: group.id } })).toBeUndefined()
  expect((await miguResource('D', copyrightId, signal(), true)).contentId).toBe(id)
  const linked = await linkedVideo(song, 'play', signal())
  expect(linked).toMatchObject({
    video: true,
    title: '演出',
    duration: 188,
    remote: { id, copyrightId, aspectRatio: '16:9', playCount: 987 }
  })
  expect(linked.id).toBe(video().id)
  for (const [quality, code] of [
    [720, '050012'],
    [480, '050019'],
    [1080, '050015']
  ] as const) {
    expect(await resolveMedia(linked, signal(), quality, 'download')).toBe(url)
    const q = urls.at(-1)!.searchParams
    expect(Object.fromEntries(q)).toEqual({
      mvContentId: id,
      mvCopyrightId: copyrightId,
      format: code,
      url: format.url,
      size: format.size
    })
  }
  expect(JSON.stringify(linked)).not.toContain('movie.mp4')
})

const sqLogin = { code: '000001', info: '您正在点播超清品质视频资源，先登录哦' }
it.each(['play', 'download'] as const)(
  'requests the same MV at HQ only after an SQ login notice for %s',
  async (purpose) => {
    const urls = install({}, {}, manifest(), sqLogin)
    expect(await resolveMedia(video(), signal(), 1080, purpose)).toBe(url)
    expect(
      urls.slice(1).map((u) => [u.searchParams.get('mvContentId'), u.searchParams.get('format')])
    ).toEqual([
      [id, '050015'],
      [id, '050012']
    ])
  }
)
it.each([
  { info: '先登录' },
  { code: '299999' },
  { mvContentId: other },
  { vipFlag: 1 },
  { allowtimes: 1 },
  { order: 1 },
  { isTrial: true },
  { noDownload: 1 },
  { playUrl: url }
])('rejects a conflicting or unrelated SQ error without another request %j', async (patch) => {
  const urls = install({}, {}, manifest(), { ...sqLogin, ...patch })
  await expect(resolveMedia(video(), signal(), 1080, 'download')).rejects.toThrow()
  expect(urls).toHaveLength(2)
})
it('reports login for an SQ-only MV and never exceeds a lower requested quality', async () => {
  const urls = install({ rateFormats: detail.rateFormats.slice(2) }, {}, manifest(), sqLogin)
  await expect(resolveMedia(video(), signal(), 1080, 'play')).rejects.toMatchObject({
    detail: 'migu-login'
  })
  await expect(resolveMedia(video(), signal(), 720, 'play')).rejects.toMatchObject({
    detail: 'video-address'
  })
  expect(urls.filter((u) => u.pathname.endsWith('mvplayinfo.do'))).toHaveLength(1)
})

it.each([
  { contentId: other },
  { copyrightId: 'other' },
  { isMvPaid: 1 },
  { vipFlag: 1 },
  { copyright: '0' },
  { migumvDuration: '00:00:20' },
  { resourceType: '2' },
  { needEncrypt: 1 },
  { isDownload: '0' }
])('stops mismatches and restrictions before obtaining a video link %j', async (patch) => {
  const urls = install(patch)
  await expect(resolveMedia(video(), signal(), 720, 'download')).rejects.toThrow()
  expect(urls).toHaveLength(1)
})
it.each([
  { order: 1 },
  { allowtimes: 1 },
  { code: '000001' },
  { isTrial: true },
  { noDownload: 1 },
  { mvContentId: other },
  { playUrl: 'https://evil.example/video.m3u8' },
  { playUrl: url.replace('.cn/', '.cn:8080/') },
  { playUrl: url.replace('/vod/', '/trial/') }
])('does not send rejected responses to a decoder %j', async (access) => {
  const urls = install({}, access)
  await expect(resolveMedia(video(), signal(), 720, 'download')).rejects.toThrow()
  expect(urls).toHaveLength(2)
})

it('proxies only opaque tokens bound to this MV and accepts a complete longer video cut', async () => {
  install({}, {}, manifest(undefined, 260))
  const v = video()
  const text = await (await qiVideo(v, 'index.m3u8', 720, signal())).text()
  expect(text).not.toContain('migu.cn')
  const token = text
    .split('\n')
    .find((x) => x.startsWith('light://'))!
    .split('/')
    .at(-1)!
  await expect(qiVideo({ ...v, id: 'MG-MV-' + '0'.repeat(64) }, token, 720, signal())).rejects.toThrow()
  expect((await (await qiVideo(v, token, 720, signal())).arrayBuffer()).byteLength).toBe(188)
  const parts = await qiParts(v, new URL(url), signal())
  expect(parts.duration).toBe(260)
  expect(await parts.parts[0](signal())).toHaveLength(188)
})
it.each([
  manifest('../segment.ts'),
  manifest('https://evil.example/a.ts'),
  manifest('sub.m3u8'),
  manifest('#EXT-X-KEY:METHOD=AES-128'),
  manifest(undefined, 45),
  manifest().replace('#EXT-X-ENDLIST', '')
])('rejects unsafe and incomplete VOD', async (list) => {
  install({}, {}, list)
  await expect(qiParts(video(), new URL(url), signal())).rejects.toThrow()
  await expect(qiVideo(video(), 'index.m3u8', 720, signal())).rejects.toThrow()
})

function missingPart(status: number, contentRange?: string) {
  const urls = install()
  const original = fetch
  const requests: Array<string | null> = []
  vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => {
    if (!String(u).endsWith('.ts')) return original(u, init)
    requests.push(new Headers(init?.headers).get('range'))
    if (requests.length === 1 || !contentRange) return new Response(null, { status })
    return new Response(new Uint8Array(188).fill(71), {
      status: 206,
      headers: { 'content-type': 'video/mp2t', 'content-length': '188', 'content-range': contentRange }
    })
  })
  return { requests, urls }
}
it.each(['play', 'download'])(
  'retries one missing Migu segment without losing bytes during %s',
  async (purpose) => {
    const { requests } = missingPart(404, 'bytes 0-187/188')
    const v = video()
    if (purpose === 'download') {
      const { parts } = await qiParts(v, new URL(url), signal())
      expect(await parts[0](signal())).toHaveLength(188)
    } else {
      const text = await (await qiVideo(v, 'index.m3u8', 1080, signal())).text()
      const token = text
        .split('\n')
        .find((x) => x.startsWith('light://'))!
        .split('/')
        .at(-1)!
      const response = await qiVideo(v, token, 1080, signal())
      expect(response.status).toBe(200)
      expect(response.headers.has('content-range')).toBe(false)
      expect((await response.arrayBuffer()).byteLength).toBe(188)
    }
    expect(requests).toEqual([null, 'bytes=0-'])
  }
)
it.each(['bytes 0-187/376', 'bytes 188-375/376', 'bytes 0-375/376'])(
  'rejects a partial TS segment %s',
  async (range) => {
    missingPart(404, range)
    const { parts } = await qiParts(video(), new URL(url), signal())
    await expect(parts[0](signal())).rejects.toThrow('incomplete')
  }
)
it('does not skip a missing segment or retry authorization failures', async () => {
  for (const code of [403, 404]) {
    const { requests } = missingPart(code)
    const { parts } = await qiParts(video(), new URL(url), signal())
    await expect(parts[0](signal())).rejects.toMatchObject({
      detail: code === 404 ? 'migu-segment' : 'unavailable'
    })
    expect(requests).toHaveLength(code === 404 ? 3 : 1)
  }
})
it('stops segment recovery on cancellation', async () => {
  const { requests } = missingPart(404)
  const { parts } = await qiParts(video(), new URL(url), signal())
  const c = new AbortController()
  const result = parts[0](c.signal)
  c.abort()
  await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  expect(requests).toHaveLength(1)
})

it('keeps labelled plain Migu lyrics as unsynchronised text', async () => {
  vi.stubGlobal('fetch', async (input: string) =>
    input.includes('resourceinfo')
      ? Response.json({ resource: [{ copyrightId: 'abc', lrcUrl: 'https://d.musicapp.migu.cn/a' }] })
      : new Response('@migu music@\r\n第一行\r\n第二行')
  )
  const [song] = miguTrack({ copyrightId: 'abc', songName: '原文' })
  const l = await mg.lyrics(song, signal())
  expect(l?.native.format).toBe('txt')
  expect(l?.lyric).toContain('第一行')
  expect(l?.lyric).not.toContain('@migu')
})
