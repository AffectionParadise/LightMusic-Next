import { afterEach, expect, it, vi } from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { detailPlays, entityPlays, providerPlays } from '../../src/shared/playCount'
import { discover } from '../../src/services/catalogue/discover'
import { playlistInfo } from '../../src/services/catalogue/playlistInfo'
import { remoteTrack } from '../../src/services/media/remote'
import { resourceFavorites } from '../../src/core/legacy'
import { Library, publicInfo } from '../../src/main/library/library'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
afterEach(() => vi.unstubAllGlobals())
const signal = () => AbortSignal.timeout(3000)

it('selects KuGou lifetime totals for both numeric and global playlist IDs, including a real zero', async () => {
  const data = [
    { specialid: 6409645, specialname: '晚风', play_count: '182447', total_play_count: '40713603' },
    { specialid: 0, gid: 'collection_3_27', specialname: '星光', play_count: '50', total_play_count: '0' },
    { specialid: 17, specialname: '旧歌', play_count: '1.2万', total_play_count: '-1' }
  ]
  const fetch = vi.fn(async (input: string) => {
    const url = new URL(input)
    if (url.pathname === '/v1/search/special')
      return Response.json({ status: 1, data: { lists: data, total: 3 } })
    if (url.pathname.endsWith('/info_v2'))
      return Response.json({
        status: 1,
        data: {
          global_specialid: 'collection_3_27',
          specialname: '星光',
          total_play_count: 0,
          playcount: 95
        }
      })
    return Response.json({
      status: 1,
      data: { specialid: 6409645, specialname: '晚风', playcount: 40713603 }
    })
  })
  vi.stubGlobal('fetch', fetch)
  const { items } = await discover('playlist', '试听', 1, signal(), 'KG')
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(items.map((i) => [i.id, i.plays])).toEqual([
    ['6409645', 40713603],
    ['collection_3_27', 0],
    ['17', 12000]
  ])
  for (const { id, plays } of items.slice(0, 2)) {
    expect(await playlistInfo('KG', id, signal())).toMatchObject({ plays, item: { id, plays } })
  }
  expect(
    resourceFavorites({ playlistCollection: [{ ...data[0], source: 1, id: '6409645' }] })[0].plays
  ).toBe(40713603)
  expect(entityPlays('KG', 'album', data[0])).toBe(182447)
  expect(providerPlays(data[0])).toBe(182447)
})

it.each([
  ['MG', { opNumItem: { playNum: '2241759' } }, 2241759],
  ['QQ', { listennum: 182 }, 182],
  ['KW', { playnum: '0' }, 0],
  ['BI', { statistic: { play: '1.2万' } }, 12000],
  ['ME', { view_count: 30 }, 30],
  ['QS', { entity: { playlist: { stats: { count_visible: '327' } } } }, 327],
  ['QS', { stats: { count_visible: 32 } }, 32]
] as const)('uses the %s playlist counter before ambiguous fields', (source, row, expected) => {
  expect(entityPlays(source, 'playlist', { play_count: 90, ...row })).toBe(expected)
})

it('uses positive radio totals before placeholder zeros without inventing a listener count', () => {
  for (const site of ['NC','XM','ME','QQ','KG']) {
    expect(entityPlays(site, 'radio', { playCount: 0, listenCount: '1.2万' })).toBe(12000)
    expect(entityPlays(site, 'radio', { playCount: 16, totalPlayCount: 357 })).toBe(357)
    expect(entityPlays(site, 'radio', { playCount: 0, stats: { count_play: 9 } })).toBe(9)
    expect(entityPlays(site, 'radio', { playCount: 0, subCount: 33, programCount: 79 })).toBeUndefined()
  }
})

it('preserves confirmed zeroes except for NetEase radio placeholders with a known positive count', () => {
  const station = { kind: 'radio', source: 'NC' } as const
  expect(detailPlays(station, 0, 71056456)).toBe(71056456)
  expect(detailPlays(station, 0)).toBe(0)
  expect(detailPlays(station, 3, 11)).toBe(3)
  expect(detailPlays({ ...station, source: 'XM' }, 0, 23)).toBe(0)
  expect(detailPlays({ ...station, kind: 'playlist' }, 0, 11)).toBe(0)
  expect(detailPlays(station, undefined, 0)).toBe(0)
  expect(detailPlays(station, undefined)).toBeUndefined()
})

it('maps KuGou MV historyheat to the same field as history_heat without treating song heat as plays', async () => {
  const row = { mvhash: 'a'.repeat(32), videoname: '晚风', singername: '歌手', historyheat: 107054181 }
  vi.stubGlobal('fetch', async () => Response.json({ status: 1, data: { info: [row], total: 1 } }))
  const { songs } = await discover('mv', '晚风', 1, signal(), 'KG')
  expect(publicInfo(songs[0]).plays).toBe(107054181)
  expect(providerPlays({ history_heat: 107054181 }, true)).toBe(107054181)
  expect(providerPlays({ HistoryHeat: 0 }, true)).toBe(0)
  expect(providerPlays(row)).toBeUndefined()
})

it('keeps a play count when an album track omits it and accepts a later zero', () => {
  const lib = new Library(join(tmpdir(), randomUUID()))
  const song = () => remoteTrack('NC', 17, 'Song', 'Artist', 'Album', 150)[0]
  const hit = song()
  hit.remote!.playCount = 541
  lib.add([hit])
  lib.add([song()])
  expect(lib.s.tracks[hit.id].plays).toBe(541)
  const fresh = song()
  fresh.remote!.playCount = 0
  lib.add([fresh])
  expect(lib.s.tracks[hit.id].plays).toBe(0)
  const other = song()
  other.remote!.id = 'other'
  lib.add([other])
  expect(lib.s.tracks[hit.id].plays).toBeUndefined()
})
