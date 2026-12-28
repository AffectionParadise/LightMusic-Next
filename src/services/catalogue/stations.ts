import { asRows, get, metadata, resultCount, tiles, type Mapping, type Row } from './catalogue'
import { obj, remoteTrack, rowsOf, clean } from '../media/remote'

// 猫耳的标签、推荐与常规目录共用返回格式。服务明确拒绝时不能继续读取残留的列表。
export async function meDirectory(path: string, signal: AbortSignal) {
  const data = await get('https://www.missevan.com/' + path, signal)
  if (data.success === false) throw Error('restricted')
  return data
}

export const meAlbum: Mapping = (t) => [t.id, t.title, t.username, t.front_cover || t.cover_image]

export async function meTagPlaylists(tag: string, order: 0 | 1, page: number, signal: AbortSignal) {
  const data = await meDirectory(
    `explore/tagalbum?order=${order}&tid=${encodeURIComponent(tag)}&p=${page}&pagesize=30`,
    signal
  )
  return tiles('ME', 'playlist', data.albums, meAlbum)
}

export function dramaPage(group: Row, page: number, actor = false) {
  const p = obj(group.pagination)
  if (p.p != null && Number(p.p) !== page) throw Error('schema page')
  const list = asRows(group.Datas)
  const result = tiles('ME', 'radio', actor ? list.map((t) => t.drama || t) : list, (t) => [
    t.id,
    t.name,
    t.author || t.type_name,
    t.cover
  ])
  const total = resultCount(p.count)
  const more =
    typeof p.has_more === 'boolean' ? p.has_more : p.maxpage != null ? page < Number(p.maxpage) : undefined
  return { ...result, more, total }
}

// 三个节目集合沿用 Java MeRadioInfoReq 指定的顺序。
export function dramaEpisodes(info: Row, id: string) {
  const drama = obj(info.drama)
  if (drama.id != null && String(drama.id) !== id) throw Error('schema id')
  const groups = obj(info.episodes)
  const keys = ['episode', 'ft', 'music']
  if (!keys.some((k) => Array.isArray(groups[k]))) throw Error('schema')
  return keys.flatMap((k) => rowsOf(groups[k])).filter((t) => /^[1-9]\d*$/.test(String(t.sound_id)))
}

export function sound(t: Row) {
  return metadata(
    remoteTrack(
      'ME',
      t.sound_id || t.id,
      t.soundstr || t.name,
      t.username || t.author,
      t.albumTitle || t.drama_name || t.album_name,
      Number(t.duration) / 1000
    ),
    t.front_cover || t.cover_image || t.cover,
    {
      releaseId: t.drama_id,
      credits: t.username && t.user_id ? [{ id: t.user_id, name: clean(t.username) }] : undefined
    }
  )
}
