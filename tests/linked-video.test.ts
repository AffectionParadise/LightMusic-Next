import { afterEach, expect, it, vi } from 'vitest'
import { mvBinding, boundMv, videoFromSong } from '../src/services/mvBinding'
import { linkedVideo, videoDate } from '../src/services/mvDetails'
import { decodeSongs } from '../src/services/online'
import { kwSong, qqSong } from '../src/services/catalogue'
import { remoteTrack } from '../src/services/remote'
import { discover } from '../src/services/discover'
import { NotAvailable } from '../src/services/mediaSources'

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
