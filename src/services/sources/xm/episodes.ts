import { onFlag, offFlag } from '../../../shared/access'
import { playCount } from '../../../shared/playCount'
import type { XmDetails } from '../../../shared/ximalaya'
import { metadata, resultCount, type Results, type Row } from '../../catalogue/catalogue'
import { clean, obj, remoteTrack, rowsOf } from '../../media/remote'
import { albums, numeric, optional, uniqueRows, web, webData } from './web'

export async function nearby(id: string, album: string, signal: AbortSignal, span = 15) {
  if (!numeric.test(id) || !numeric.test(album)) throw Error('id')
  const rows = uniqueRows(
    await webData(
      '/m-revision/page/track/queryRelativeTracksById?trackId=' +
        id +
        '&preOffset=' +
        span +
        '&nextOffset=' +
        span +
        '&countKeys=play&order=2',
      signal
    ),
    (t) => t.id
  )
  const valid = rows.flatMap((row) => {
    const t = obj(row.trackInfo),
      stats = obj(row.statCountInfo)
    if (String(t.id) !== String(row.id) || String(t.albumId) !== album) return []
    return [
      { ...t, playCount: String(stats.id) === String(t.id) ? playCount(stats.playCount) : undefined } as Row
    ]
  })
  if (!valid.some((t) => String(t.id) === id)) throw Error('schema id')
  return valid
}
async function albumFields(id: string, signal: AbortSignal) {
  const data = await web('album/v1/simple?albumId=' + id, signal)
  const t = obj(data.albumPageMainInfo)
  if (String(data.albumId) !== id || !onFlag(t.isPublic)) throw Error('schema id')
  return t
}
export async function addEpisodeStats(r: Results, id: string, signal: AbortSignal, album?: Row) {
  const pivot = r.songs[Math.floor(r.songs.length / 2)]?.remote?.id
  if (!pivot) return
  const list = await optional(signal, (s) => nearby(String(pivot), id, s, r.xm?.partial ? 30 : 15))
  if (!list) return
  // Links are provided only when both lists agree on the full run of IDs.
  // Numeric episode IDs need not be in chronological order.
  const partial = r.xm?.partial
  if (partial && r.songs.length > 1) {
    const ids = list.map((t) => String(t.id))
    const positions = r.songs.map((song) => ids.indexOf(String(song.remote?.id)))
    const first = positions[0],
      step = positions[1] - first
    if (Math.abs(step) === 1 && positions.every((v, i) => v >= 0 && v === first + i * step)) {
      const link = (pos: number) => (ids[pos] ? id + '_' + partial.sort + '_' + ids[pos] : undefined)
      if (partial.page > 1) partial.previous = link(first - step)
      partial.next = link(first + positions.length * step)
    }
  }
  const byId = new Map(list.map((t) => [String(t.id), t]))
  for (const song of r.songs) {
    const meta = song.remote!
    const t = byId.get(String(meta.id))
    if (!t) continue
    if (t.playCount != null) meta.playCount = t.playCount
    if (
      !meta.credits &&
      numeric.test(clean(t.anchorId)) &&
      song.artist &&
      (!album || String(album.anchorUid) === String(t.anchorId))
    )
      meta.credits = [{ id: t.anchorId, name: song.artist }]
  }
}
// The player sends a window around a particular episode, never a general
// page cursor. Do not advertise arbitrary pages or concatenate opposite sorts.
export async function playerWindow(
  id: string,
  reverse: boolean,
  signal: AbortSignal,
  anchor?: string
): Promise<Results> {
  const [album, summary] = await Promise.all([
    albumFields(id, signal),
    web('/tdk-web/seo/search/albumInfo?albumId=' + id, signal)
  ])
  const last = anchor || clean(summary.lastUptrackId),
    uid = clean(album.anchorUid)
  if (!offFlag(album.isPaid) || String(summary.albumId) !== id || !numeric.test(last) || !numeric.test(uid))
    throw Error('schema id')
  const sort = reverse ? 1 : 0
  const data = await web('play/v1/show?id=' + last + '&sort=' + sort + '&size=30&ptype=1', signal)
  const page = resultCount(data.pageNum)
  if (String(data.albumId) !== id || Number(data.sort) !== sort || !page || Number(data.pageSize) !== 30)
    throw Error('schema page')
  const items = uniqueRows(data.tracksAudioPlay, (t) => t.trackId)
  if (
    items.length > 30 ||
    !items.some((t) => String(t.trackId) === last) ||
    items.some((t) => String(t.albumId) !== id || String(t.anchorId) !== uid)
  )
    throw Error('schema id')
  const artist = clean(album.anchorName || album.nickname)
  const songs = items.flatMap((t) =>
    metadata(
      remoteTrack('XM', t.trackId, t.trackName, artist, t.albumName || album.albumTitle, t.duration),
      t.trackCoverPath || album.cover,
      { releaseId: id, credits: artist ? [{ id: uid, name: artist }] : undefined }
    )
  )
  if (!songs.length) throw Error('schema')
  const r: Results = {
    items: [],
    songs,
    more: false,
    xm: { partial: { page, count: resultCount(summary.trackCount), sort } }
  }
  await addEpisodeStats(r, id, signal, album)
  return r
}

export async function related(term: string, signal: AbortSignal): Promise<Results> {
  const match = /^([12])_([1-9]\d{0,19})$/.exec(term)
  if (!match) throw Error('id')
  const [, type, id] = match
  const [data, stats, keywords, extra] = await Promise.all([
    web('seo/hotWordAlbums?id=' + id + '&queryType=' + type, signal),
    type === '1' ? optional(signal, (s) => web('comment/albumStatistics/' + id, s)) : undefined,
    type === '1' ? optional(signal, (s) => web('recommend/album/kw?albumId=' + id, s)) : undefined,
    type === '2'
      ? optional(signal, (s) => web('/m-revision/page/track/queryTrackPage/' + id, s))
      : undefined
  ])
  const result = albums(data.hotWordAlbums)
  if (type === '1') result.items = result.items.filter((t) => t.id !== id)
  if (extra && String(extra.id) === id && String(obj(extra.trackDetailInfo).id) === id) {
    const seen = new Set(result.items.map((t) => t.id))
    const classic = albums(
      rowsOf(extra.classicListenAlbums).flatMap((t) => {
        const info = obj(t.albumInfo),
          stats = obj(t.statCountInfo)
        if (
          !t.id ||
          String(t.id) !== String(info.id) ||
          String(t.id) !== String(stats.id) ||
          seen.has(String(t.id))
        )
          return []
        return [{ ...info, trackCount: stats.trackCount, playCount: stats.playCount }]
      })
    )
    result.items.push(...classic.items)
  }
  const words = String(keywords?.albumId) === id ? obj(keywords?.recKw).recommendText : null
  const xm: XmDetails = {
    comments: stats?.isAlbumCommentShow === true ? resultCount(stats.totalCommentCount) : undefined
  }
  if (Array.isArray(words))
    xm.tags = words
      .filter((t) => typeof t === 'string')
      .map(clean)
      .filter(Boolean)
      .slice(0, 10)
  return { ...result, xm, more: false }
}
export async function context(id: string, signal: AbortSignal): Promise<Results> {
  if (!numeric.test(id)) throw Error('id')
  const info = await web('track/simple?trackId=' + id, signal)
  const t = obj(info.trackInfo),
    album = obj(info.albumInfo),
    category = clean(album.categoryId),
    uid = clean(t.anchorUid)
  if (String(t.trackId) !== id) throw Error('schema id')
  const [list, tax, host] = await Promise.all([
    nearby(id, clean(album.albumId), signal, 12),
    numeric.test(category)
      ? optional(signal, (s) =>
          web('category/queryProductCategory?ptype=2&id=' + id + '&categoryId=' + category, s)
        )
      : undefined,
    numeric.test(uid) ? optional(signal, (s) => web('user/basic?uid=' + uid, s)) : undefined
  ])
  const cat = obj(tax?.category)
  const tags =
    String(tax?.id) === id && String(cat.categoryId) === category
      ? [
          ...new Set(
            [
              cat.categoryTitle,
              cat.subcategoryDisplayName,
              ...rowsOf(tax?.metas).map((a) => a.metaDisplayName)
            ]
              .map(clean)
              .filter(Boolean)
          )
        ].slice(0, 15)
      : []
  const songs = list.flatMap((a) => {
    const name = String(a.anchorId) === uid && String(host?.uid) === uid ? clean(host?.nickName) : ''
    const rows = metadata(
      remoteTrack('XM', a.id, a.title, name, a.albumTitle || album.title, a.duration),
      a.cover || album.coverPath,
      { playCount: a.playCount, releaseId: album.albumId, credits: name ? [{ id: uid, name }] : undefined }
    )
    if (onFlag(a.isTrailer)) for (const song of rows) song.remote!.isPreview = true
    return rows
  })
  return { items: [], songs, xm: { tags }, more: false }
}
