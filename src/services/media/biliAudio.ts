import { asRows, get, metadata, tiles, tracks, type Context, type Results, type Row } from '../catalogue/catalogue'
import { clean, obj, remoteTrack, rowsOf } from './remote'

const base = 'https://www.bilibili.com/audio/music-service-c/web/'
const menuId = (t: Row) => clean(t.menuId || obj(t.statistic).sid)
async function pageData(path: string, signal: AbortSignal) {
  const r = await get(base + path, signal)
  if (r.code && Number(r.code) !== 0) throw Error('schema ' + r.code)
  return obj(r.data)
}
function song(t: Row, excerpt = false) {
  const id = clean(t.id)
  if (!/^[1-9]\d{0,22}$/.test(id) || Number(t.limit) > 0 || Number(t.is_paid) > 0) return []
  return metadata(
    remoteTrack('BI', id, t.title, t.author || t.uname, t.album, t.duration),
    t.cover || t.pic,
    {
      catalogueMatch: excerpt,
      credits: t.uid && t.uname ? [{ id: clean(t.uid), name: clean(t.uname) }] : undefined
    }
  )
}
// The chart embeds a small selection. Never claim that this is the full playlist.
async function chartSelection(id: string, signal: AbortSignal) {
  const rank = await pageData('menu/rank?ps=30&pn=1', signal)
  const entry = asRows(rank.data).find((t) => menuId(t) === id)
  const entries = rowsOf(entry?.audios)
    .filter((t) => /^[1-9]\d{0,22}$/.test(clean(t.id)))
    .slice(0, 3)
  if (!entries.length) return
  const rows = await Promise.all(
    entries.map(async (item) => {
      try {
        const details = await pageData(
          'song/info?sid=' + item.id,
          AbortSignal.any([signal, AbortSignal.timeout(3500)])
        )
        if (clean(details.id) !== clean(item.id)) return []
        return song({ ...item, ...details, album: entry?.title }, true)
      } catch {
        return []
      }
    })
  )
  signal.throwIfAborted()
  const songs = rows.flat()
  if (songs.length) return { items: [], songs, more: false }
}
export async function biliAudio({ kind, term, page, signal }: Context): Promise<Results> {
  const slice = 'ps=30&pn=' + page
  if (kind === 'playlistId') {
    if (!/^[1-9]\d{0,22}$/.test(term)) throw Error('id')
    try {
      const data = await pageData('song/of-menu?sid=' + term + '&' + slice, signal)
      const result = tracks(data.data, (t) => song(t))
      return {
        ...result,
        more: data.pageCount != null ? page < Number(data.pageCount) : result.songs.length === 30
      }
    } catch (error) {
      if (page !== 1 || !(error instanceof Error) || !/^HTTP 404$|^schema -404$/.test(error.message))
        throw error
      const preview = await chartSelection(term, signal).catch(() => undefined)
      signal.throwIfAborted()
      if (preview) return preview
      throw error
    }
  }
  const path = kind === 'hot' ? 'menu/rank' : kind === 'allPlaylists' ? 'home/list-rank' : 'menu/hit'
  const data = await pageData(path + '?' + slice, signal)
  const result = tiles('BI', 'playlist', data.data, (t) => [
    kind === 'allPlaylists' ? obj(t.statistic).sid || t.menuId : menuId(t),
    t.title,
    t.uname,
    t.cover
  ])
  return {
    ...result,
    more: data.pageCount != null ? page < Number(data.pageCount) : result.items.length === 30
  }
}

export async function biliAuthor(
  id: string,
  page: number,
  signal: AbortSignal,
  popular = false
): Promise<Results> {
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  const r = await get(
    'https://api.bilibili.com/audio/music-service/web/song/upper?order=' +
      (popular ? 2 : 1) +
      '&uid=' +
      id +
      '&pn=' +
      page +
      '&ps=30',
    signal
  )
  if (Number(r.code) !== 0) throw Error('schema ' + r.code)
  const data = obj(r.data)
  const list = asRows(data.data)
  const result = tracks(list, (t) => (t.uid && clean(t.uid) !== id ? [] : song({ ...t, uid: t.uid || id })))
  return { ...result, more: data.pageCount != null ? page < Number(data.pageCount) : list.length === 30 }
}
