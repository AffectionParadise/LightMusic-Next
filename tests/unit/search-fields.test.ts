import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { songFields, supplement } from '../../src/services/catalogue/songFields'
import { remoteTrack } from '../../src/services/media/remote'
import { downloadFields } from '../../src/shared/download'
import { entityPlays, providerPlays } from '../../src/shared/playCount'

afterEach(() => vi.unstubAllGlobals())

it('does not replace the requested release with a playback match or clear missing tags', () => {
  const track = remoteTrack('KG', 777, '题名', '甲', '未知专辑')[0]
  const alt = remoteTrack('KW', 222, '题名 (现场版)', '甲 / 乙', '乙专辑')[0]
  expect(downloadFields(track)).toEqual({ title: '题名', artist: '甲' })
  expect(downloadFields(track, alt)).toEqual({ title: '题名', artist: '甲', album: '乙专辑' })
  track.remote!.albumName = '原版'
  expect(downloadFields(track, alt)).toEqual({ title: '题名', artist: '甲', album: '原版' })
})

it('reads nested recording fields without inheriting unrelated counters', () => {
  const songs = remoteTrack('QS', 999, '题名', '甲', { name: '唱片' })
  const row = {
    entity: {
      track_wrapper: {
        track: { album: { name: '唱片', id: 88, playCount: 888 }, statistics: { play_count: '2.6万' } }
      }
    }
  }
  const [song] = songFields(songs, row)
  expect(song.album).toBe('唱片')
  expect(song.remote).toMatchObject({ albumName: '唱片', releaseId: '88', playCount: 26000 })
  expect(
    providerPlays({
      heat: 21,
      HeatLevel: 12,
      albumPlayCount: 9,
      mvPlayCnt: 7,
      stats: { count_visible: 15 },
      play: 1
    })
  ).toBeUndefined()
  expect(providerPlays({ mvPlayCnt: 7 }, true)).toBe(7)
  expect(providerPlays({ view_count_formatted: '1,011次播放' })).toBe(1011)
  expect(providerPlays({ play_count: 0 })).toBe(0)
  expect(entityPlays('KG', 'album', { play_count: 0, play_times: 0 })).toBeUndefined()
  expect(entityPlays('KG', 'album', { play_count: 0, total_play_count: 12 })).toBe(12)
  expect(entityPlays('KG', 'album', { play_count: 0, albumPlayCount: 99 })).toBe(99)
  expect(entityPlays('NC', 'album', { play_count: 0 })).toBe(0)
})

it('joins KuGou albums by verified ID once, preserving order, existing titles and partial failures', async () => {
  const lookups: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.pathname.endsWith('/special/song')) {
      const info = [987061, 987062, 987061, 987063, 987064].map((album_id, i) => ({
        album_id,
        album_audio_id: 100 + i,
        filename: '甲 - 曲目' + i,
        duration: 180,
        hash: '1'.repeat(32),
        album_name: i === 3 ? '原始专辑' : ''
      }))
      return Response.json({ status: 1, data: { total: 5, info } })
    }
    const id = u.searchParams.get('albumid')!
    lookups.push(id)
    if (id === '987064') throw Error('offline')
    return Response.json({ status: 1, data: { albumid: 987061, albumname: '第一张' } })
  })
  const getPage = () => discover('playlistId', '9764231', 1, AbortSignal.timeout(3500), 'KG')
  const { songs } = await getPage()
  expect(songs.map((t) => t.title)).toEqual([0, 1, 2, 3, 4].map((i) => '曲目' + i))
  expect(songs.map((t) => t.album)).toEqual(['第一张', '', '第一张', '原始专辑', ''])
  expect(songs.map((t) => t.remote?.albumName)).toEqual(songs.map((t) => t.album))
  expect(lookups.sort()).toEqual(['987061', '987062', '987064'])
  await getPage()
  expect(lookups.filter((id) => id === '987061')).toHaveLength(1)
})

it('selects the valid full-size Migu artist image from the singular array field', async () => {
  const result = [{
    id: '42',
    name: '甲',
    img: 'https://invalid.example/other.jpg',
    singerPicUrl: [
      { imgSizeType: '01', img: '/data/oss/small.jpg' },
      { imgSizeType: '03', img: '/data/oss/main.jpg' }
    ]
  }]
  vi.stubGlobal('fetch', async () => Response.json({ singerResultData: { result } }))
  const page = await discover('artist', '甲', 1, AbortSignal.timeout(3000), 'MG')
  expect(page.items[0]).toMatchObject({ id: '42', image: 'https://d.musicapp.migu.cn/data/oss/main.jpg' })
})

it('supplements only missing Qishui playlist artwork and rejects the wrong playlist ID', async () => {
  const art = 'https://p3-luna.douyinpic.com/img/example.jpg'
  const ids: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    if (url.pathname.endsWith('/sug')) {
      const sugs = ['31', '32', '33'].map((id) => ({
        content_type: 'playlist',
        entity: { playlist: { id, title: '清单' + id, cover: id === '33' ? art : undefined } }
      }))
      return Response.json({ sugs })
    }
    if (url.pathname.endsWith('/playlist/detail')) {
      ids.push(url.searchParams.get('playlist_id')!)
      return Response.json({ playlist: { id: '31', title: '清单31', cover_url: { urls: [art] } } })
    }
    return Response.json({ result_groups: [] })
  })
  const page = await discover('playlist', '清单', 1, AbortSignal.timeout(3000), 'QS')
  expect(ids.sort()).toEqual(['31', '32'])
  expect(page.items.map((i) => i.image)).toEqual([art, undefined, art])
  expect(page.items.every((i) => i.suggestion)).toBe(true)
})

it('limits optional lookups and honours cancellation while loading additional fields', async () => {
  const controller = new AbortController()
  let started = 0
  await expect(
    supplement(Array.from({ length: 60 }), controller.signal, async () => {
      started++
      if (started === 4) controller.abort()
    })
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(started).toBe(4)
})
