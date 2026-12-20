import {
  asRows,
  resultCount,
  get,
  metadata,
  tiles,
  tracks,
  type Context,
  type Results,
  type Row
} from '../catalogue/catalogue'
import { collectionInfo } from '../catalogue/collectionInfo'
import { songFields } from '../catalogue/songFields'
import { deniesDownload, hasPlaybackBlock } from '../../shared/access'
import { clean, obj, remoteTrack, rowsOf } from './remote'

const base = 'https://www.bilibili.com/audio/music-service-c/web/'
const menuId = (t: Row) => clean(t.menuId || obj(t.statistic).sid)
async function pageData(path: string, signal: AbortSignal) {
  const r = await get(base + path, signal)
  if (r.code && Number(r.code) !== 0) throw Error('schema ' + r.code)
  return obj(r.data)
}
export function audioSong(t: Row, excerpt = false) {
  const id = clean(t.id)
  if (
    !/^[1-9]\d{0,22}$/.test(id) ||
    Number(t.limit) > 0 ||
    Number(t.is_paid) > 0 ||
    Number(t.is_pay) > 0 ||
    hasPlaybackBlock(t)
  )
    return []
  return songFields(
    metadata(remoteTrack('BI', id, t.title, t.author || t.uname, t.album, t.duration), t.cover || t.pic, {
      catalogueMatch: excerpt,
      credits: t.uid && t.uname ? [{ id: clean(t.uid), name: clean(t.uname) }] : undefined
    }),
    t
  )
}
// The H5 payload is a single ordered snapshot. songNum describes this menu,
// snum has a different scope. Never import embedded media URLs.
export async function publicMenu(
  id: string,
  page: number,
  signal: AbortSignal
): Promise<Results | undefined> {
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  const api = 'https://api.bilibili.com/audio/music-service-c/'
  const budget = AbortSignal.any([signal, AbortSignal.timeout(4500)])
  let response: Row
  try {
    response = await get(api + 'h5/menus/' + id, budget).catch((error) => {
      if (error instanceof Error && error.message === 'HTTP 404') return get(api + 'menus/' + id, budget)
      throw error
    })
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof Error && /^HTTP 40[13]$/.test(error.message)) throw Error('restricted')
    return
  }
  signal.throwIfAborted()
  if ([-101, -403, 62002, 62012, 72010002].includes(Number(response.code))) throw Error('restricted')
  if (Number(response.code) !== 0) return
  const data = obj(response.data)
  const m = obj(data.menusRespones)
  if (m.menuId == null || !Array.isArray(data.songsList)) return
  if (String(m.menuId) !== id) throw Error('schema menu')
  if (Number(m.isOff) || Number(m.off)) throw Error('restricted')
  if (!clean(m.title)) return
  const rows = asRows(data.songsList)
  const count = resultCount(m.songNum)
  if (!rows.length) return
  const start = (page - 1) * 30
  const slice = rows.slice(start, start + 30)
  const songs = slice.flatMap((t) => {
    if (
      (t.song_id != null && String(t.song_id) !== String(t.id)) ||
      Number(t.is_off) ||
      Number(t.is_locked) ||
      Number(t.is_del) ||
      hasPlaybackBlock(t) ||
      Number(t.is_paid) ||
      (t.status != null && Number(t.status) !== 2)
    )
      return []
    const tracks = audioSong({
      id: t.id,
      uid: t.mid,
      uname: t.uploader_name,
      title: t.title,
      author: t.author,
      cover: t.cover_url,
      duration: t.duration,
      limit: t.limit,
      is_pay: t.is_pay,
      playCount: t.play_num
    })
    for (const song of tracks) if (Number(t.is_cacheable) === 0 || deniesDownload(t)) song.noDownload = true
    return tracks
  })
  const partial = songs.length !== slice.length || (count != null && rows.length !== count)
  const total = Math.max(count ?? 0, rows.length)
  return {
    items: [],
    songs,
    total,
    more: start + 30 < rows.length,
    album:
      page === 1
        ? collectionInfo('BI', id, {
            id: m.menuId,
            name: m.title,
            by: m.uname,
            owner: m.uid,
            text: m.intro,
            image: m.coverUrl,
            tracks: total,
            plays: m.playNum
          })
        : undefined,
    bili: partial ? { partial: 'incomplete' } : undefined
  }
}

// The chart embeds a small selection. Never claim that this is the full playlist.
async function chartSelection(id: string, signal: AbortSignal): Promise<Results | undefined> {
  const budget = AbortSignal.any([signal, AbortSignal.timeout(4500)])
  let entry: Row | undefined
  for (let pn = 1; pn <= 3; pn++) {
    const rank = await pageData('menu/rank?ps=30&pn=' + pn, budget)
    entry = asRows(rank.data).find((t) => menuId(t) === id && !Number(t.off))
    if (entry || !(Number(rank.pageCount) > pn)) break
  }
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
        return audioSong({ ...item, ...details, album: entry?.title }, true)
      } catch {
        return []
      }
    })
  )
  signal.throwIfAborted()
  const songs = rows.flat()
  if (songs.length) return { items: [], songs, more: false, bili: { partial: 'excerpt' } }
}
export async function biliAudio({ kind, term, page, signal }: Context): Promise<Results> {
  const slice = 'ps=30&pn=' + page
  if (kind === 'playlistId') {
    if (!/^[1-9]\d{0,22}$/.test(term)) throw Error('id')
    try {
      const data = await pageData('song/of-menu?sid=' + term + '&' + slice, signal)
      if (data.curPage != null && Number(data.curPage) !== page) throw Error('schema page')
      const list = asRows(data.data)
      if (page === 1 && !list.length) {
        const snapshot = await publicMenu(term, page, signal)
        if (snapshot) return snapshot
      }
      const result = tracks(list, (t) => audioSong(t))
      return {
        ...result,
        total: resultCount(data.totalSize),
        more: data.pageCount != null ? page < Number(data.pageCount) : list.length === 30
      }
    } catch (error) {
      if (!(error instanceof Error) || !/^HTTP 404$|^schema -404$/.test(error.message)) throw error
      const snapshot = await publicMenu(term, page, signal)
      if (snapshot) return snapshot
      if (page !== 1) throw error
      const preview = await chartSelection(term, signal).catch(() => undefined)
      signal.throwIfAborted()
      if (preview) return preview
      throw error
    }
  }
  const path = kind === 'hot' ? 'menu/rank' : kind === 'allPlaylists' ? 'home/list-rank' : 'menu/hit'
  const data = await pageData(path + '?' + slice, signal)
  const identify = (t: Row) =>
    kind === 'allPlaylists' ? clean(obj(t.statistic).sid || t.menuId) : menuId(t)
  const result = tiles(
    'BI',
    'playlist',
    asRows(data.data).filter((t) => !Number(t.off) && /^[1-9]\d{0,22}$/.test(identify(t))),
    (t) => [
      identify(t),
      t.title,
      t.uname,
      t.cover,
      { trackCount: resultCount(t.snum) || undefined, creatorId: clean(t.uid) || undefined }
    ]
  )
  return {
    ...result,
    total: resultCount(data.totalSize),
    more: data.pageCount != null ? page < Number(data.pageCount) : asRows(data.data).length === 30
  }
}

export async function biliAuthor(
  id: string,
  page: number,
  signal: AbortSignal,
  order: 1 | 2 | 3 = 1
): Promise<Results> {
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  const r = await get(
    'https://api.bilibili.com/audio/music-service/web/song/upper?order=' +
      order +
      '&uid=' +
      id +
      '&pn=' +
      page +
      '&ps=30',
    signal
  )
  if ([-403, -352, -412, -101].includes(Number(r.code))) throw Error('restricted')
  if (Number(r.code) !== 0) throw Error('schema ' + r.code)
  const data = obj(r.data)
  if (data.curPage != null && Number(data.curPage) !== page) throw Error('schema page')
  const list = asRows(data.data)
  const result = tracks(list, (t) =>
    t.uid && clean(t.uid) !== id ? [] : audioSong({ ...t, uid: t.uid || id })
  )
  return {
    ...result,
    total: resultCount(data.totalSize),
    more: data.pageCount != null ? page < Number(data.pageCount) : list.length === 30
  }
}
