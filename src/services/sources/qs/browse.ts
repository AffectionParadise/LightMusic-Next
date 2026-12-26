import { supplement } from '../../catalogue/songFields'
import { onFlag } from '../../../shared/access'
import { playlistInfo } from '../../catalogue/playlistInfo'
import { catalogueQuality } from '../../catalogue/catalogueQuality'
import { withAlbum } from '../../catalogue/collectionInfo'
import { sodaSearchUrl } from '../../search/searchApi'
import { sodaCover } from '../../catalogue/sodaCover'
import { sodaArtist } from '../../catalogue/sodaArtist'
import { asRows, get, tiles, tracks, metadata, resultCount, type Context, type Results, type Row } from '../../catalogue/catalogue'
import { body, obj, remoteTrack, rowsOf } from '../../providers'
import { credits, json } from '../../media/remote'
import type { Entity } from '../../../shared/model'

const trackOf = (row: Row) =>
  obj(row.track || obj(obj(row.entity).track_wrapper).track || obj(row.media_resource).track || row)

const songCharts = { hotSongs: '7036274230471712007', new: '7060812597884869927' }

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'new' || kind === 'hotSongs')
    return page === 1
      ? browse({ source: 'QS', kind: 'rankId', term: songCharts[kind], page, signal })
      : { items: [], songs: [], more: false }
  // The Java client also ships the public chart directory. Entries contain no songs.
  if (kind === 'rank')
    return tiles(
      'QS',
      'rank',
      [
        {
          id: songCharts.hotSongs,
          name: '热歌榜',
          description: '每周热度最高的 50 首歌，每周四更新',
          cover: 'tos-cn-i-b829550vbb/d0d8d48461a62748e84689cdf049b19a.png'
        },
        {
          id: songCharts.new,
          name: '新歌榜',
          description: '近期发行的热门新歌，每周四更新',
          cover: 'tos-cn-i-b829550vbb/f12f7eb5b54d0899c7c724df009668a8.png'
        },
        {
          id: '7061475546400005410',
          name: '欧美榜',
          description: '每周热门外文歌曲，每周四更新',
          cover: 'tos-cn-i-b829550vbb/33747550ed5499b58feda42a21748637.png'
        },
        {
          id: '7415959718721494311',
          name: '音乐人歌曲榜',
          description: '抖音音乐人开放平台歌曲周榜',
          cover: 'tos-cn-v-2774c002/o8FQKiQQBxHWa2hzsBNAgYOX6iEHEAibADAbfB'
        }
      ],
      (t) => [
        t.id,
        t.name,
        t.description,
        'https://p3-luna.douyinpic.com/img/' + t.cover + '~tplv-b829550vbb-resize:960:960.png'
      ]
    )
  const q = encodeURIComponent(term)
  if (kind === 'recommended' || kind === 'hot') {
    const path = kind === 'recommended' ? 'feed/playlist-square' : 'pc/discover/mix'
    const result = obj(json(await body('https://api.qishui.com/luna/' + path, signal, null)))
    if ([result.status_code, obj(result.status_info).status_code].some((code) => code != null && Number(code) !== 0))
      throw Error('restricted')
    const data =
      kind === 'recommended' ? result.items : asRows(result.inner_block).flatMap((g) => rowsOf(g.resources))
    const resultPage = tiles('QS', 'playlist', data, (r) => {
      const t = obj(obj(r.entity).playlist)
      return [t.id, t.title, obj(t.owner).nickname, sodaCover(t), {
        trackCount: resultCount(t.count_tracks ?? t.resource_cnt)
      }]
    })
    return { ...resultPage, more: result.has_more === true && resultPage.items.length > 0 }
  }
  const paths: Record<string, string> = {
    rankId: 'pc/charts/' + q,
    albumId: 'pc/albums/' + q,
    playlistId: 'pc/playlist/detail?playlist_id=' + q
  }
  const path = paths[kind]
  const artist = kind === 'artistId' ? await sodaArtist(term, page, false, signal) : undefined
  const raw = artist
    ? ''
    : await body(
        path
          ? 'https://api.qishui.com/luna/' +
              path +
              (kind === 'rankId' ? '?count=30&cursor=' + (page - 1) * 30 : '')
          : sodaSearchUrl(kind, term, page),
        signal
      )
  const data = raw.trim() ? obj(json(raw)) : {}
  if (data.status_code && Number(data.status_code) !== 0) throw Error('restricted')
  if (kind.endsWith('Id')) {
    const rows =
      artist?.rows ||
      obj(data.chart).track_ranks ||
      data.track_ranks ||
      data.media_resources ||
      data.tracks ||
      obj(data.album).tracks
    const whole = kind === 'playlistId' || kind === 'albumId'
    const chart = kind === 'rankId'
    if (chart && obj(data.chart).id != null && String(obj(data.chart).id) !== term) throw Error('schema id')
    let all = asRows(rows)
    if (chart) {
      // A rank and its attached track can disagree. Repair only from the
      // matching ID on this same chart, keeping the empty slot otherwise.
      const byId = new Map(all.map(trackOf).map((track) => [String(track.id), track]))
      all = all.map((row) => {
        const id = obj(row.rank).track_id
        if (id == null) return row
        const track = byId.get(String(id))
        return track ? { ...row, track } : {}
      })
    }
    const entries = tracks(whole ? all.slice((page - 1) * 30, page * 30) : all, (r) => {
      const t = trackOf(r)
      return metadata(
        remoteTrack('QS', t.id, t.name, t.artists, obj(t.album).name, Number(t.duration) / 1000),
        sodaCover(t) || sodaCover(t.album),
        {
          credits: credits(t.artists),
          ...(chart && onFlag(t.is_trial) && { is_trial: true }),
          releaseId: obj(t.album).id,
          qualityType: catalogueQuality('QS', t)
        }
      )
    }, chart ? { page: 1 } : undefined)
    // The chart endpoint returns the full snapshot even with a nonzero cursor.
    if (chart) return { ...entries, total: all.length, more: false }
    if (whole) {
      const result = { ...entries, total: all.length, more: page * 30 < all.length }
      if (kind !== 'albumId') return result
      const a = obj(data.album_info || data.album),
        artists = rowsOf(a.artists)
      return withAlbum(result, 'QS', term, {
        id: a.id,
        name: a.name,
        by: a.artists,
        owner: artists.length === 1 ? artists[0].id : undefined,
        image: sodaCover(a),
        published: a.release_date,
        tracks: a.count_tracks,
        text: a.description
      })
    }
    return artist ? { ...entries, more: artist.more } : entries
  }
  const key = kind
  let dataList = rowsOf(data.result_groups)[0]?.data || data.playlists || data.items
  let suggestion = false
  if (!Array.isArray(dataList) || !dataList.length) {
    if (page > 1) return { items: [], songs: [] }
    const r = await get('https://api.qishui.com/luna/pc/sug?q=' + q, signal)
    dataList = asRows(r.sugs).filter((t) => t.content_type === key && obj(t.entity)[key])
    suggestion = true
  }
  const found = tiles('QS', key as Entity['kind'], dataList, (r) => {
    const t = obj(obj(r.entity)[key] || r[key] || r)
    return [
      t.id,
      t.name || t.title || (suggestion ? r.suggestion : ''),
      t.artists || obj(t.owner).nickname,
      sodaCover(t)
    ]
  })
  if (key === 'album') {
    // Search suggestions can carry only the album ID, name and release date.
    await supplement(
      found.items.filter((t) => !t.image && /^[1-9]\d{0,23}$/.test(t.id)),
      signal,
      async (item, budget) => {
        const data = await get('https://api.qishui.com/luna/pc/albums/' + item.id, budget)
        const album = obj(data.album_info || data.album)
        if (!budget.aborted && String(album.id) === item.id) item.image = sodaCover(album)
      }
    )
  }
  if (key === 'playlist') {
    await supplement(
      found.items.filter((t) => !t.image),
      signal,
      async (item, budget) => {
        const { item: detail } = await playlistInfo('QS', item.id, budget)
        if (budget.aborted || detail.id !== item.id) return
        item.image = detail.image
        item.plays ??= detail.plays
        item.by ||= detail.by
      }
    )
  }
  if (suggestion) for (const item of found.items) item.suggestion = true
  const more = rowsOf(data.result_groups)[0]?.has_more
  return { ...found, more: !suggestion && (typeof more === 'boolean' ? more : found.items.length >= 20) }
}
