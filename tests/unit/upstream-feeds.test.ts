import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import { clearFeedRows } from '../../src/services/catalogue/tagResults'
import { recommendationTags } from '../../src/shared/recommendations'
import type { BrowseKind } from '../../src/shared/catalogue'

const read = (site: string, kind: BrowseKind, term: string, page = 1) =>
  discover(kind, term, page, new AbortController().signal, site)
function responses(...values: unknown[]) {
  const request = vi.fn(async (_url: string) => {
    const value = values.shift()
    return typeof value === 'string' ? new Response(value) : Response.json(value)
  })
  vi.stubGlobal('fetch', request)
  return request
}
afterEach(() => {
  vi.unstubAllGlobals()
  clearFeedRows()
})

it('paginates a stable 5sing edition and preserves cover and original identities', async () => {
  const row = { songId: 8, songName: 'Title', singerId: 42, singerName: 'Artist', songKind: 1 }
  const songs = [
    row,
    row,
    { ...row, songKind: 2 },
    { ...row, songKind: 9 },
    { ...row, songId: 'bad' },
    ...Array.from({ length: 29 }, (_, i) => ({ ...row, songId: 20 + i }))
  ]
  const mock = responses('new_first_publish_songs = ' + JSON.stringify(songs) + ';')
  const first = await read('FS', 'new', '新歌首发')
  expect(first.total).toBe(31)
  expect(first.songs[0].remote).toMatchObject({ id: 'yc_8', credits: [{ id: '42', name: 'Artist' }] })
  expect(first.songs[1].remote?.id).toBe('fc_8')
  expect(await read('FS', 'new', '新歌首发', 2)).toMatchObject({
    songs: [{ remote: { id: 'yc_48' } }],
    more: false
  })
  expect(mock).toHaveBeenCalledTimes(1)
})

it('maps every 5sing category to its own JSON group without running remote expressions', async () => {
  const keys = ['composite', 'ancientStyle', 'pop', 'nation', 'rock', 'animeGame', 'ballad']
  const data = Object.fromEntries(
    keys.map((key, i) => [
      key,
      {
        yc: [{ songId: 10 + i, songName: 'Original' }],
        fc: [{ songId: 10 + i, songName: 'Cover' }]
      }
    ])
  )
  const tags = recommendationTags('FS', 'new').filter((tag) => tag.includes('精选 · '))
  expect(tags.length).toBe(14)
  responses(...tags.map(() => 'web_rec_data = ' + JSON.stringify(data)), 'web_rec_data = window.bad();')
  for (const [i, tag] of tags.entries()) {
    const page = await read('ALL', 'new', tag)
    expect(page.songs[0].remote?.id).toBe((i % 2 ? 'fc_' : 'yc_') + (10 + Math.floor(i / 2)))
  }
  await expect(read('FS', 'new', tags[0])).rejects.toThrow()
})

it('keeps non-song resource and creator IDs separate in the homepage lists', async () => {
  responses(
    'hot_song_list = [{"userId":2,"songlistId":"a3","title":"List"},{"title":"No owner"}]',
    'video_list = {"mv":[{"mvId":91,"mvTitle":"Video","mvDuration":"03:01"}]}',
    'bz_songs = {"dowload":[{"songId":12,"songKind":3,"songName":"Backing"}]}'
  )
  expect((await read('FS', 'recommended', '首页热门歌单')).items).toMatchObject([
    { kind: 'playlist', id: '2_a3', creatorId: '2' }
  ])
  expect((await read('FS', 'mvTop', '首页精选 MV')).songs).toMatchObject([
    { video: true, remote: { id: '91', duration: 181 } }
  ])
  expect((await read('FS', 'hotSongs', '首页伴奏下载榜')).songs[0].remote?.id).toBe('bz_12')
})

it('checks both Kuwo recording IDs, resource types and playback and download flags', async () => {
  const video = {
    source: 7,
    sourceId: 'a;b;c;0;1;MUSIC_21;0;0;21',
    mp4sig1: '1',
    name: 'Clip',
    artist: 'Artist',
    payInfo: { cannotOnlinePlay: '1', cannotDownload: '1' }
  }
  const data = {
    hotMv: { list: [video, { ...video, sourceId: video.sourceId + '8' }] },
    playList: {
      list: [
        { source: 8, sourceId: '5', name: 'List', inFo: '44首歌曲' },
        { source: 51, sourceId: '8', name: 'Other' }
      ]
    },
    newSingleSong: {
      list: [{ id: '4', songName: 'New', albumId: '3', artistId: '2', artist: 'Artist', download: '0' }]
    }
  }
  const mock = responses(...Array(3).fill({ status: 200, data }))
  expect((await read('KW', 'mvTop', '首页热门 MV')).songs).toMatchObject([
    { video: true, restricted: true, noDownload: true, remote: { id: '21' } }
  ])
  expect((await read('KW', 'recommended', '首页推荐歌单')).items).toMatchObject([
    { id: '5', trackCount: 44 }
  ])
  expect((await read('KW', 'new', '首页新单曲')).songs).toMatchObject([
    { noDownload: true, remote: { id: '4', releaseId: '3' } }
  ])
  expect((await read('KW', 'new', '首页新单曲', 2)).songs).toEqual([])
  expect(mock).toHaveBeenCalledTimes(3)
})

it('keeps Migu cover text as description and audition IDs distinct from copyright IDs', async () => {
  responses(
    {
      code: '000000',
      data: {
        playLists: [
          { resType: 2021, resId: '1', txt: 'Set', txt2: 'Description' },
          { resType: 2, resId: '2', txt: 'Song' }
        ]
      }
    },
    { code: '000000', data: [{ resType: 2, resId: '31', copyrightId: '42', txt: 'Title' }] },
    { code: '290001' }
  )
  expect((await read('MG', 'recommended', '首页精选歌单')).items).toMatchObject([
    { id: '1', description: 'Description', by: '' }
  ])
  expect((await read('MG', 'hotSongs', '会员试听榜')).songs).toMatchObject([
    { noDownload: true, remote: { id: '42', contentId: '31' } }
  ])
  await expect(read('MG', 'recommended', '首页精选歌单')).rejects.toThrow('restricted')
})

it('skips duplicate stations and unrelated Douban sidebars and links', async () => {
  const station = { id: 4, name: 'Show', programCount: 15 }
  responses(
    { code: 200, data: [{ categoryName: 'Talks', radios: [station, station] }] },
    '<h2>豆瓣新碟榜</h2><ul><li><p class="entry"><a href="https://music.douban.com/subject/123/">New</a> / Artist</p>' +
      '<p class="entry"><a href="https://invalid.example/subject/44/">Bad</a></p></li></ul>'
  )
  expect((await read('NC', 'hotRadio', '分类精选电台')).items).toMatchObject([
    { kind: 'radio', name: 'Show', trackCount: 15 }
  ])
  expect((await read('DB', 'newAlbum', '豆瓣新碟榜')).items).toMatchObject([{ id: '123', by: 'Artist' }])
})

it('continues short Soda batches only while the provider reports more', async () => {
  const row = { entity: { playlist: { id: '457', title: 'List', count_tracks: 4 } } }
  responses(
    { items: [row], has_more: true },
    { items: [], has_more: true },
    { inner_block: [{ resources: [row] }], has_more: false },
    { status_code: 0, status_info: { status_code: 403 }, items: [] }
  )
  expect(await read('QS', 'recommended', '')).toMatchObject({
    items: [{ id: '457', trackCount: 4 }],
    more: true
  })
  expect((await read('QS', 'recommended', '', 2)).more).toBe(false)
  expect((await read('QS', 'hot', '')).more).toBe(false)
  await expect(read('QS', 'recommended', '')).rejects.toThrow('restricted')
})

it('validates Soda chart identity and preserves trial information through the new tabs', async () => {
  const id = '7060812597884869927'
  const rows = [{ track: { id: '7', name: 'Short', is_trial: true } }]
  const chart = { id, track_ranks: rows }
  const request = responses({ chart }, { chart }, { status_info: { status_code: 401 }, items: [] })
  expect((await read('QS', 'new', '')).songs[0].remote).toMatchObject({ id: '7', is_trial: true })
  expect(request.mock.calls[0][0]).toContain('/charts/' + id)
  await expect(read('QS', 'hotSongs', '')).rejects.toThrow('schema id')
  await expect(read('QS', 'recommended', '')).rejects.toThrow('restricted')
})
