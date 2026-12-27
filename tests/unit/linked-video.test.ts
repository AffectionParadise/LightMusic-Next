import { afterEach, expect, it, vi } from 'vitest'
import { mvBinding, boundMv, videoFromSong } from '../../src/services/media/mvBinding'
import { linkedVideo, videoDate } from '../../src/services/media/mvDetails'
import { decodeSongs, stream } from '../../src/services/online'
import { kwSong, qqSong } from '../../src/services/catalogue/catalogue'
import { remoteTrack } from '../../src/services/media/remote'
import { discover } from '../../src/services/catalogue/discover'
import { NotAvailable, resolveMedia } from '../../src/services/media/mediaSources'

const signal = new AbortController().signal
const hash = 'a'.repeat(32)
function song(source = 'NC', mvId = '888') {
  const row = remoteTrack(source, '13', '歌曲', '歌手', '专辑', 193)[0]
  Object.assign(row.remote!, {
    mvId,
    albumThumbUrl: 'https://example.com/album.jpg',
    hash: '123',
    canDownload: false,
    payDown: 1
  })
  return row
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
it('keeps the explicit video reference in each supported search mapper', () => {
  const nc = decodeSongs('NC', {
    result: {
      songs: [
        { id: 13, name: '歌曲', mv: 888 },
        { id: 14, name: '另一个', mvid: 989 }
      ]
    }
  })
  expect(nc.map(boundMv)).toEqual(['888', '989'])
  const kg = decodeSongs('KG', {
    data: {
      lists: [{ ID: '13', SongName: '歌曲', SingerName: '歌手', FileHash: 'x', MvHash: hash.toUpperCase() }]
    }
  })
  expect(boundMv(kg[0])).toBe(hash)
  expect(boundMv(qqSong({ mid: 'songmid', title: '歌曲', mv: { vid: 'abcdefg' } })[0])).toBe('abcdefg')
  expect(boundMv(kwSong({ MUSICRID: 'MUSIC_13', SONGNAME: '歌曲', MVFLAG: 1 })[0])).toBe('13')
})
it('handles chart, album, search and legacy video fields without using an audio hash or external address', () => {
  expect(mvBinding('KG', { mvdata: [{ hash }], mvhash: 'f'.repeat(32) })).toBe(hash)
  for (const field of ['mvhash', 'mv_hash', 'video_hash'])
    expect(mvBinding('KG', { [field]: hash })).toBe(hash)
  expect(mvBinding('KG', { landscape_mv: { video_hash: hash } })).toBe(hash)
  for (const field of ['hasmv', 'mp4sig1', 'MVFLAG'])
    expect(mvBinding('KW', { [field]: '1' }, '13')).toBe('13')
  for (const t of [
    song('NC', '0'),
    song('KW', '14'),
    song('KG', ''),
    song('KG', '0'.repeat(32)),
    song('QQ', 'https://example.com'),
    song('MG', '55555'),
    { ...song(), video: true },
    { ...song(), path: 'offline.mp3' }
  ])
    expect(boundMv(t)).toBeUndefined()
  expect(mvBinding('KG', { hash })).toBeUndefined()
  expect(mvBinding('KW', { MVPIC: 'cover' }, '13')).toBeUndefined()
})
it('falls through empty or invalid catalogue aliases without inventing an association', () => {
  expect(mvBinding('NC', { mvId: 0, mv: '', mvid: 887 })).toBe('887')
  expect(mvBinding('QQ', { mvId: '', mv: { vid: '00000' }, vid: 'abcde' })).toBe('abcde')
  expect(mvBinding('KG', { mvdata: [{ hash: '0'.repeat(32) }, { hash }] })).toBe(hash)
  expect(mvBinding('KG', { mvdata: { hash } })).toBe(hash)
  expect(mvBinding('KW', { mvId: '0', MVFLAG: 0, hasmv: '1' }, '13')).toBe('13')
  expect(mvBinding('KW', { mvId: '14', MVFLAG: 1 }, '13')).toBeUndefined()
  expect(mvBinding('KW', { hasmv: 0, mp4sig1: 0 }, '13')).toBeUndefined()
})

it('creates an independent video identity without inherited permissions, URLs or audio runtime', () => {
  const track = song('KG', hash)
  const video = videoFromSong(track)!
  expect(video.id).not.toBe(track.id)
  expect(video.remote).toMatchObject({ hash, id: hash, duration: 0 })
  expect(video.video).toBe(true)
  expect(video.remote).not.toHaveProperty('canDownload')
  expect(video.remote).not.toHaveProperty('albumThumbUrl')
  expect(track.duration).toBe(193)
})
it('normalises four distinct metadata responses and keeps only display data', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  request.mockResolvedValueOnce(
    Response.json({
      code: 200,
      data: {
        id: 888,
        name: '现场',
        duration: 188000,
        artists: [{ name: '歌手', id: 8 }],
        playCount: 33,
        publishTime: '2020-04-05',
        url: 'hidden'
      }
    })
  )
  const nc = await linkedVideo(song(), 'play', signal)
  expect(nc).toMatchObject({
    duration: 188,
    title: '现场',
    remote: { id: '888', playCount: 33, pubTime: '2020-04-05' }
  })
  expect(JSON.stringify(nc)).not.toContain('hidden')
  request.mockResolvedValueOnce(
    Response.json({
      status: 1,
      data: { info: { hash, filename: '团体 - 单曲', mv_timelength: 126000, history_heat: 2 } }
    })
  )
  expect(await linkedVideo(song('KG', hash), 'play', signal)).toMatchObject({
    artist: '团体',
    title: '单曲',
    duration: 126
  })
  request.mockResolvedValueOnce(
    Response.json({
      code: 0,
      req: { code: 0, data: { abcde: { vid: 'abcde', name: '版本', duration: 213, pubdate: 1704067200 } } }
    })
  )
  expect(await linkedVideo(song('QQ', 'abcde'), 'play', signal)).toMatchObject({
    title: '版本',
    duration: 213,
    remote: { pubTime: '2024-01-01' }
  })
  request.mockResolvedValueOnce(
    Response.json({
      code: 200,
      data: {
        name: '演出',
        rid: 13,
        hasmv: 1,
        mvpayinfo: { play: 0, down: 1 },
        artist: '甲&乙',
        mvPlayCnt: 6
      }
    })
  )
  expect(await linkedVideo(song('KW', '13'), 'play', signal)).toMatchObject({
    artist: '甲、乙',
    remote: { payDown: 1, playCount: 6 }
  })
  expect(videoDate('untrusted')).toBeUndefined()
})
it('uses the same artist names and IDs when Kuwo refreshes linked MV metadata', async () => {
  vi.stubGlobal('fetch', async () => Response.json({
    code: 200,
    data: { rid: 13, hasmv: 1, artist: '甲\\\\u0026乙', artistid: 7, allartistid: '7&8' }
  }))
  expect(await linkedVideo(song('KW', '13'), 'play', signal)).toMatchObject({
    artist: '甲、乙',
    remote: { artist: '甲、乙', credits: [{ id: '7', name: '甲' }, { id: '8', name: '乙' }] }
  })
})
it('verifies Kuwo MV playback at playUrl even when musicInfo marks the song MV as paid', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const info = { code: 200, data: { rid: 13, hasmv: 1, mvpayinfo: { play: 1, vid: 42, down: 1 } } }
  const url = 'https://kw-bj.kuwo.cn/video/sample.mp4'
  request
    .mockResolvedValueOnce(Response.json(info))
    .mockResolvedValueOnce(Response.json({ code: 200, data: { url } }))
    .mockResolvedValueOnce(
      new Response(new Uint8Array([0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0]), {
        status: 206,
        headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-15/8192' }
      })
    )
  const track = song('KW', '13')
  const mv = await linkedVideo(track, 'play', signal)
  const response = await stream(mv, 'bytes=0-15', signal)
  expect(response.status).toBe(206)
  expect(response.headers.get('content-type')).toBe('video/mp4')
  await response.body?.cancel()
  expect(String(request.mock.calls[1][0])).toContain('/playUrl?mid=13&type=mv&')
  expect(String(request.mock.calls[2][0])).toBe(url)
  expect(JSON.stringify(mv)).not.toContain(url)
  await expect(stream(mv, null, signal, 128000, 'download')).rejects.toThrow(NotAvailable)
  expect(request).toHaveBeenCalledTimes(3)
  request.mockResolvedValueOnce(Response.json(info))
  await expect(linkedVideo(track, 'download', signal)).rejects.toThrow(NotAvailable)
  expect(request).toHaveBeenCalledTimes(4)
})

it.each([
  { code: 403, data: {} },
  { code: 200, success: false, data: {} },
  { code: 200, data: { mid: 14 } },
  { code: 200, data: { isTrial: 1 } },
  { code: 200, data: { freeTrialInfo: { end: 30 } } },
  { code: 200, data: { isDrm: 1 } }
])(
  'rejects a denied, preview or mismatched Kuwo MV response before fetching its URL (%#)',
  async (reply) => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ ...reply, data: { url: 'https://kw-bj.kuwo.cn/video/file.mp4', ...reply.data } })
      )
    vi.stubGlobal('fetch', request)
    const [mv] = remoteTrack('KW', '13', '歌曲', '歌手', 'MV', 0, true)
    await expect(stream(mv, null, signal)).rejects.toThrow(NotAvailable)
    expect(request).toHaveBeenCalledTimes(1)
  }
)

it('stops on mismatched identity, blocked videos, cancelled requests and independent download refusals', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  request.mockResolvedValueOnce(Response.json({ code: 200, data: { id: 889 } }))
  await expect(linkedVideo(song(), 'play', signal)).rejects.toThrow('schema id')
  request.mockResolvedValueOnce(Response.json({ code: 200, data: { id: 888, freeTrialInfo: {} } }))
  await expect(linkedVideo(song(), 'play', signal)).rejects.toThrow(NotAvailable)
  request.mockResolvedValueOnce(
    Response.json({ code: 200, data: { rid: 13, hasmv: 1, mvpayinfo: { play: 0, down: 1 } } })
  )
  await expect(linkedVideo(song('KW', '13'), 'download', signal)).rejects.toThrow(NotAvailable)
  await expect(linkedVideo(song(), 'play', AbortSignal.abort())).rejects.toMatchObject({
    name: 'AbortError'
  })
  expect(request).toHaveBeenCalledTimes(3)
})
it('returns completed music hall sites when the 15 second deadline expires even if another fetch ignores abort', async () => {
  const deadline = new AbortController()
  const timeouts = vi
    .spyOn(AbortSignal, 'timeout')
    .mockImplementation((ms) => (ms === 15000 ? deadline.signal : new AbortController().signal))
  vi.stubGlobal('fetch', (url: string) =>
    String(url).endsWith('/toplist')
      ? Promise.resolve(Response.json({ code: 200, list: [{ id: 73, name: '榜单' }] }))
      : new Promise(() => {})
  )
  const job = discover('rank', '', 1, signal, 'ALL')
  await new Promise<void>((resolve) => setImmediate(resolve))
  deadline.abort()
  const result = await job
  expect(result.items).toEqual(
    expect.arrayContaining([expect.objectContaining({ source: 'NC', id: '73' })])
  )
  expect(result.failed).toContain('KG')
  expect(timeouts.mock.calls.filter(([ms]) => ms === 15000)).toHaveLength(1)
})

it('checks the Kuwo MV endpoint despite stale presence and recording flags, keeping downloads blocked', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const url = 'https://kw-bj.kuwo.cn/video/sample.mp4'
  request
    .mockResolvedValueOnce(Response.json({ code: 200, data: { rid: 13, hasmv: 0, payInfo: { play: 1 } } }))
    .mockResolvedValueOnce(Response.json({ code: 200, data: { mid: 13, url } }))
  const video = await linkedVideo(song('KW', '13'), 'play', signal)
  video.remote!.payPlay = 1
  expect(await resolveMedia(video, signal, 720, 'play')).toBe(url)
  await expect(resolveMedia(video, signal, 720, 'download')).rejects.toThrow(NotAvailable)
  expect(request).toHaveBeenCalledTimes(2)
  const [mapped] = kwSong(
    { id: 13, name: 'Song', MVFLAG: 0, hasmv: '1', payInfo: { play: 1, download: 1 }, isdownload: 0 },
    true
  )
  expect(mapped.remote?.payPlay).toBeUndefined()
  expect(mapped.remote?.download).toBeUndefined()
})

it('keeps video-specific download refusals when the player queues an otherwise playable MV', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ code: 200, data: { id: 888, canDownload: false } }))
  vi.stubGlobal('fetch', request)
  const video = await linkedVideo(song(), 'play', signal)
  expect(video.remote?.noDownload).toBe(true)
  await expect(stream(video, null, signal, 720, 'download')).rejects.toThrow(NotAvailable)
  expect(request).toHaveBeenCalledTimes(1)
})

it.each(['QQ', 'KG', 'QI', 'YY', 'HK', 'FS'])(
  'selects a usable %s rendition within the requested quality and purpose',
  async (source) => {
    const id = source === 'KG' ? hash : '12345'
    const [video] = remoteTrack(source, id, 'Title', 'Artist', 'MV', 0, true)
    const hosts: Record<string, string> = {
      QQ: 'a.video.qq.com',
      KG: 'a.kugou.com',
      QI: 'cdn.91q.com',
      YY: 'cdn.yinyuetai.com',
      HK: 'v.bdstatic.com',
      FS: 'a.kugou.com'
    }
    const url = (file: string) => 'https://' + hosts[source] + '/' + file + '.mp4'
    const hi = { url: url('hi'), canDownload: 0 }
    const lo = { url: url('lo'), canDownload: 1 }
    const payload = () =>
      ({
        QQ: {
          code: 0,
          getMvUrl: {
            code: 0,
            data: {
              [id]: {
                mp4: [
                  { filetype: 30, ...hi },
                  { filetype: 20, ...lo }
                ]
              }
            }
          }
        },
        KG: {
          play_limit_tips: '0',
          mvdata: { sq: { ...hi, downurl: hi.url }, hd: { ...lo, downurl: lo.url } }
        },
        QI: {
          data: {
            canDownload: 1,
            allRate: [
              { resolution: 'r720', ...hi, path: hi.url },
              { resolution: 'r480', ...lo, path: lo.url }
            ]
          }
        },
        YY: {
          data: {
            canDownload: 1,
            fullClip: {
              urls: [
                { streamType: 2, ...lo },
                { streamType: 1, ...hi }
              ]
            }
          }
        },
        HK: {
          data: {
            apiData: {
              curVideoMeta: {
                canDownload: 1,
                clarityUrl: [
                  { key: 'sc', ...hi },
                  { key: 'hd', ...lo }
                ]
              }
            }
          }
        },
        FS: {
          data: [
            { title: '超清', ...hi },
            { title: '高清', ...lo }
          ]
        }
      })[source]
    vi.stubGlobal('fetch', async () => Response.json(payload()))
    const quality = source === 'YY' ? 1080 : 720
    expect(await resolveMedia(video, signal, quality, 'play')).toBe(hi.url)
    expect(await resolveMedia(video, signal, quality, 'download')).toBe(lo.url)
    Object.assign(hi, { isTrial: 1 })
    expect(await resolveMedia(video, signal, quality, 'play')).toBe(lo.url)
    Object.assign(lo, { isDrm: true })
    await expect(resolveMedia(video, signal, quality, 'play')).rejects.toThrow(NotAvailable)
  }
)

it('does not retry a full-video denial, mismatched fallback or nested error containing an address', async () => {
  const url = 'https://a.vod.126.net/a.mp4'
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ code: 200, data: { id: 888, code: 403, url } }))
    .mockResolvedValueOnce(Response.json({ code: 200, isTrial: true, data: { id: 888, url } }))
    .mockResolvedValueOnce(Response.json({ code: 200, data: { id: 888 } }))
    .mockResolvedValueOnce(Response.json({ code: 200, data: { id: 889, brs: { 720: url } } }))
  vi.stubGlobal('fetch', request)
  const video = videoFromSong(song())!
  for (let i = 0; i < 3; i++) await expect(stream(video, null, signal, 720)).rejects.toThrow(NotAvailable)
  expect(request).toHaveBeenCalledTimes(4)
})

it('distinguishes a QQ MV without addresses from a denied or invalid rendition', async () => {
  const mv = videoFromSong(song('QQ', 'abcde'))!
  const reply = (item: object) =>
    Response.json({ code: 0, getMvUrl: { code: 0, data: { abcde: { mp4: [{ filetype: 30, ...item }] } } } })
  const request = vi
    .fn()
    .mockResolvedValueOnce(reply({ code: 1000, url: [], freeflow_url: [] }))
    .mockResolvedValueOnce(reply({ code: 1000, url: ['https://a.video.qq.com/blocked.mp4'] }))
  vi.stubGlobal('fetch', request)
  await expect(resolveMedia(mv, signal, 720, 'play')).rejects.toMatchObject({ detail: 'video-address' })
  await expect(resolveMedia(mv, signal, 720, 'play')).rejects.toMatchObject({ detail: 'unavailable' })
})

it('uses a lower NetEase detail rendition when the preferred entry is empty and ignores serialized false flags', async () => {
  const url = 'https://a.vod.126.net/a.mp4'
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ code: 200, data: { id: 888, trialInfo: 'false', freeTrialInfo: '0' } })
    )
    .mockResolvedValueOnce(
      Response.json({ code: 200, data: { id: 888, brs: { 1080: url + 'high', 720: '', 480: url } } })
    )
  vi.stubGlobal('fetch', request)
  const video = videoFromSong(song())!
  const { link } = await import('../../src/services/sources/nc/playback')
  expect(
    await link({
      song: video,
      id: '888',
      purpose: 'play',
      signal,
      quality: 720,
      requested: 720,
      backups: [],
      enhanced: false
    })
  ).toMatchObject({ url })
  expect(request).toHaveBeenCalledTimes(2)
})
