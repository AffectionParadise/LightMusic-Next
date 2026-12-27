import { albumByline, releaseDate } from '../../shared/albumDate'
import { displayText } from '../../shared/displayText'
import { songFields } from './songFields'
import { entityPlays, playCount, providerPlays } from '../../shared/playCount'
import { catalogueQuality } from './catalogueQuality'
import { mvBinding } from '../media/mvBinding'
import { body, json, clean, names, credits, obj, field, remoteTrack, rowsOf } from '../media/remote'
import type { Entity, Local, LyricHit } from '../../shared/model'
import { lyricHit } from '../lyrics/lyricSearch'
import type { BrowseKind } from '../../shared/catalogue'
import { validUserId } from '../../shared/user'
import { picture, avatarPicture, coverUrl } from '../../shared/picture'
export { picture }

export type Results = import('../../shared/comments').CommentPage & {
  items: Entity[]
  bili?: import('../../shared/bili').BiliDetails
  album?: import('../../shared/playlist').PlaylistInfo
  songs: Local[]
  ncGap?: { positions: number[]; unlisted: number }
  lyricHits?: Record<string, LyricHit>
  chart?: Record<string, import('../../shared/model').ChartPosition>
  // Aligned by occurrence. The same recording can occupy multiple slots.
  chartOrder?: number[]
  chartSlots?: number
  categories?: string[]
  kg?: import('../../shared/kugou').KugouDetails
  xm?: import('../../shared/ximalaya').XmDetails
  photos?: import('../../shared/model').GalleryPhoto[]
  failed?: string[]
}
export type Row = Record<string, unknown>
export type Context = { aggregate?: boolean; source: string; kind: BrowseKind; term: string; page: number; signal: AbortSignal }
type TileDetails = Pick<Entity, 'trackCount' | 'albumCount' | 'mvCount' | 'published' | 'description' | 'preview' | 'creatorId' | 'userStats' | 'kgGlobalId'>
export type Mapping = (item: Row) => [unknown, unknown, unknown?, unknown?, TileDetails?]
export function resultCount(raw: unknown) {
  const n = Number(raw)
  return raw != null && raw !== '' && Number.isSafeInteger(n) && n >= 0 ? n : undefined
}
export function userStats(source: 'BI' | 'FS', row: Row): Entity['userStats'] {
  const fs = source === 'FS'
  const gender = resultCount(fs ? row.sex : row.gender)
  return {
    gender: gender === (fs ? 0 : 1) ? 'male' : gender === (fs ? 1 : 2) ? 'female' : undefined,
    fans: resultCount(row.fans),
    following: fs ? resultCount(row.follow) : undefined,
    works: resultCount(fs ? row.totalSong : row.videos)
  }
}
export const get = async (url: string, signal: AbortSignal) => obj(json(await body(url, signal)))
export const asRows = (data: unknown) => {
  if (!Array.isArray(data)) throw Error('schema')
  return rowsOf(data)
}
export function tiles(source: string, kind: Entity['kind'], data: unknown, map: Mapping): Results {
  const items: Entity[] = []
  const unique = new Set<string>()
  for (const t of asRows(data)) {
    const [key, title, by, art, details] = map(t)
    const id = clean(key),
      name = displayText(title)
    const valid = kind === 'user' && source === 'QQ' ? validUserId(source, id) : /^[\w-]{1,120}$/.test(id)
    if (!valid || !name || unique.has(id)) continue
    unique.add(id)
    const image = coverUrl(source, art)
    const plays = entityPlays(source, kind, t)
    items.push({
      source,
      kind,
      id,
      name,
      by: kind === 'album' ? albumByline(names(by)) : names(by),
      image: kind === 'user' ? avatarPicture(image) : picture(image),
      ...(plays == null ? {} : { plays }),
      ...details,
      ...(kind === 'album' && details?.published ? { published: releaseDate(details.published) } : {})
    })
    if (items.length >= 120) break
  }
  return { items, songs: [] }
}
export function tracks(
  data: unknown,
  map: (t: Row) => Local[],
  chart?: { page: number; position?: (row: Row) => unknown }
): Results {
  const rows = asRows(data).slice(0, 1000)
  if (!chart) return { items: [], songs: rows.flatMap((row) => songFields(map(row), row)) }
  // Assign slots before discarding malformed rows. A missing song never promotes its successor.
  const offset = (chart.page - 1) * 30
  const entries = rows.flatMap((row, i) => {
    const reported = resultCount(chart.position?.(row))
    const rank = reported && reported > offset ? reported : offset + i + 1
    return songFields(map(row), row).map((song) => ({ song, rank }))
  }).sort((a, b) => a.rank - b.rank)
  return {
    items: [],
    songs: entries.map((t) => t.song),
    chartOrder: entries.map((t) => t.rank),
    chartSlots: rows.length
  }
}
export function lyricTracks(
  data: unknown,
  term: string,
  fields: (row: Row) => unknown[],
  map: (row: Row) => Local[]
) {
  const lyricHits: Record<string, LyricHit> = {}
  const result = tracks(data, (row) => {
    const songs = map(row)
    const hit = lyricHit(term, ...fields(row))
    if (hit) for (const song of songs) lyricHits[song.id] = hit
    return songs
  })
  return { ...result, lyricHits }
}
// Some providers return a complete list, while others return a slice and a total.
// Keep the provider's order (including repeated recordings) when changing pages.
export function playlistPage(
  result: Results,
  page: number,
  count: unknown,
  received = result.songs.length
): Results {
  const total = Number(count)
  if (count != null && count !== '' && Number.isSafeInteger(total) && total >= (page - 1) * 30 + received)
    return { ...result, total, more: page * 30 < total }
  return { ...result, more: received === 30 }
}
export function metadata(rows: Local[], cover: unknown, attrs: Row = {}) {
  for (const t of rows) Object.assign(t.remote!, attrs, { albumThumbUrl: picture(coverUrl(t.source, cover)) })
  return rows
}
export function seconds(d: unknown) {
  const a = String(d || 0).split(':')
  return a.length <= 3 ? a.reduce((x, n) => x * 60 + Number(n), 0) : 0
}
export async function qqRequest(module: string, method: string, param: Row, signal: AbortSignal) {
  const r = await get(
    'https://u.y.qq.com/cgi-bin/musicu.fcg?format=json&data=' +
      encodeURIComponent(JSON.stringify({ req: { module, method, param } })),
    signal
  )
  if (r.code !== 0 || obj(r.req).code !== 0) throw Error('schema ' + String(obj(r.req).code))
  return obj(obj(r.req).data)
}
// The plaza uses flat URLs, while category and feed cards nest the sizes in cover.
export function qqPlaylistCover(t: Row) {
  const cover = obj(t.cover)
  return (
    picture(t.cover_url_big) ||
    picture(cover.big_url) ||
    picture(t.cover_url_medium) ||
    picture(cover.medium_url) ||
    picture(t.cover) ||
    picture(cover.default_url) ||
    picture(t.cover_url_small) ||
    picture(cover.small_url)
  )
}
export const qqPlaylistTile: Mapping = (row) => {
  const t = obj(row.basic || row)
  return [t.tid, t.title, obj(t.creator).nick || obj(t.creator_info).nick, qqPlaylistCover(t)]
}
export function qqCover(id: unknown, singer = false) {
  if (id && /^[a-z0-9]+$/i.test(String(id)))
    return 'https://y.gtimg.cn/music/photo_new/' + (singer ? 'T001' : 'T002') + 'R300x300M000' + id + '.jpg'
}
export async function qqSuggestions(term: string, kind: string, signal: AbortSignal) {
  const data = await get(
    'https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key=' +
      encodeURIComponent(term) +
      '&format=json',
    signal
  )
  return rowsOf(field(data, 'data', kind, 'itemlist'))
}
export function qqSong(t: Row) {
  const song = obj(t.songInfo || t),
    album = obj(song.album)
  return metadata(
    remoteTrack(
      'QQ',
      song.mid || song.songmid || song.id || song.songid,
      song.title || song.name || song.songname,
      song.singer,
      album.title || album.name || song.albumname,
      song.interval
    ),
    qqCover(album.mid || song.albummid),
    {
      playCount: providerPlays(song),
      credits: credits(song.singer, 'mid'),
      releaseId: album.mid || song.albummid,
      mvId: mvBinding('QQ', song),
      songId: song.id || song.songid,
      ...(Number.isSafeInteger(song.type) && Number(song.type)>0 ? {songType:song.type} : {}),
      qualityType: catalogueQuality('QQ', song),
      mediaMid: obj(song.file).media_mid || song.strMediaMid
    }
  )
}
export function ncVideoArtists(t: Row) {
  const artists = credits(t.artists)
  return artists.length ? artists : credits([t.artist])
}
export function ncVideo(t: Row) {
  const artists = ncVideoArtists(t)
  return metadata(
    remoteTrack('NC', t.id, t.name, artists.length ? artists : t.artistName, 'MV', Number(t.duration) / 1000, true),
    t.cover || t.imgurl || t.picUrl,
    {
      playCount: providerPlays(t, true) ?? playCount(t.playTime),
      credits: artists,
      videoType: t.type,
      mlogId: t.mlogId
    }
  )
}
export function kwArtists(t: Row) {
  const ids = clean(t.allartistid || t.ALLARTISTID || t.ARTISTID || t.artistid).split(/\\+u0026|[,;&|]/i)
  const credits = displayText(t.ARTIST || t.artist)
    .split(/\s*[&＆、]\s*/)
    .map((name, i) => ({ id: ids[i]?.trim() || '', name }))
    .filter(({ name }) => name)
  return { artist: credits.map(({ name }) => name).join('、'), credits }
}
export function kwSong(t: Row, mv = false) {
  const id = clean(t.DC_TARGETID || t.id || t.musicrid || t.musicId || t.MUSICRID || t.rid).replace(/^MUSIC_/, '')
  if (mv && !mvBinding('KW', t, id)) return []
  const rights = mv ? obj(t.mvpayinfo) : {}
  const { artist, credits } = kwArtists(t)
  const art = clean(t.web_albumpic_short || t.albumpic || t.PICPATH)
  const path = art.replace(/^\/?(?:star\/albumcover\/)?/, '')
  const cover =
    [t.pic1000, t.pic700, t.pic500, t.pic300, t.albumpic, t.musicPic, t.pic, t.pic120, art]
      .map(picture)
      .find((url) => url && !/\/star\/starheads\//i.test(new URL(url).pathname)) ||
    (/^\d+\/[\w./-]+$/.test(path) && !path.includes('..')
      ? 'https://img4.kuwo.cn/star/albumcover/' + path
      : undefined)
  return metadata(
    remoteTrack(
      'KW',
      id,
      t.SONGNAME || t.NAME || t.name || t.songName,
      artist,
      mv ? 'MV' : t.ALBUM || t.album,
      t.DURATION || t.song_duration || t.duration,
      mv
    ),
    (mv && (picture(t.hts_MVPIC) || picture(t.MVPIC) || picture(t.pic))) || cover,
    {
      playCount: providerPlays(t, mv),
      mvId: mv ? undefined : mvBinding('KW', t, id),
      qualityType: mv ? undefined : catalogueQuality('KW', t),
      releaseId: mv ? undefined : t.ALBUMID || t.albumid,
      credits,
      ...(mv ? { payDown: Number(rights.down) || Number(rights.play) || 0 } : {})
    }
  )
}
