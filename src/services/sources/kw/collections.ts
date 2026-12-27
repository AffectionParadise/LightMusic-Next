import type { Local } from '../../../shared/model'
import { entityPlays } from '../../../shared/playCount'
import { collectionInfo, withAlbum } from '../../catalogue/collectionInfo'
import { asRows, kwArtists, kwSong, tracks, playlistPage, type Row } from '../../catalogue/catalogue'
import { kwId, optional, pc, playlistArt, recording, recover, web } from '../../catalogue/kuwo'
import { supplement } from '../../catalogue/songFields'
import { clean, obj } from '../../media/remote'
import { albumCover, repairRows } from './charts'

function check(data: Row, id: string, key: string, pn: number) {
  if (data[key] != null && kwId(data[key]) !== id) throw Error('schema id')
  if (data.pn != null && Number(data.pn) !== pn) throw Error('schema page')
  return data
}
async function collection(id: string, album: boolean, page: number, size: number, signal: AbortSignal) {
  const data = obj(
    album
      ? await web('album/albumInfo', { albumId: id, pn: page, rn: size }, signal)
      : await web('playlist/playListInfo', { pid: id, pn: page, rn: size }, signal)
  )
  const key = album ? 'albumid' : 'id'
  if (kwId(data[key]) !== id) throw Error('schema id')
  return check(data, id, key, page)
}

async function primary(id: string, album: boolean, page: number, size: number, signal: AbortSignal) {
  const slice = '&pn=' + (page - 1) + '&rn=' + size
  const url = album
    ? 'https://search.kuwo.cn/r.s?encoding=utf8&rformat=json' + slice + '&stype=albuminfo&albumid=' + id
    : 'https://nplserver.kuwo.cn/pl.svc?op=getlistinfo&pid=' +
      id +
      slice +
      '&encode=utf8&keyset=pl2012&identity=kuwo&pcmp4=1&vipver=MUSIC_9.0.5.0_W1&newver=1'
  const d = await pc(url, signal)
  if (d.ispub != null && String(d.ispub) === '0') throw Error('restricted')
  return check(d, id, album ? 'albumid' : 'id', page - 1)
}

async function pair(id: string, album: boolean, page: number, size: number, signal: AbortSignal) {
  if (!kwId(id)) throw Error('id')
  const main = await recover<Row | undefined>(
    signal,
    async () => {
      const data = await primary(id, album, page, size, signal)
      if (size === 1) {
        if (!clean(data.title)) throw Error('schema')
      } else asRows(data.musiclist)
      return data
    },
    async () => undefined
  )
  const read = (s: AbortSignal) => collection(id, album, page, size, s)
  const detail = main ? await optional(signal, read) : await read(signal)
  return { main, detail }
}

export async function playlistInfo(id: string, signal: AbortSignal) {
  const { main, detail } = await pair(id, false, 1, 1, signal)
  return collectionInfo('KW', id, {
    id,
    name: main?.title || detail?.name,
    by: main?.uname || detail?.uname || detail?.userName,
    owner: main?.uid,
    image: playlistArt(detail || {}) || main?.pic,
    tracks: main?.total ?? detail?.total,
    plays: entityPlays('KW', 'playlist', main || {}) ?? entityPlays('KW', 'playlist', detail || {}),
    text: main?.info || detail?.desc || detail?.info,
    tags: main?.tag || detail?.tag
  })
}

function webSong(row: Row) {
  const id = recording(row)
  return id ? kwSong({ ...row, id }) : []
}
export async function collectionPage(id: string, album: boolean, page: number, signal: AbortSignal) {
  const { main, detail } = await pair(id, album, page, 30, signal)
  const rows = asRows(main ? main.musiclist : detail?.musicList)
  const result = playlistPage(
    tracks(rows, main ? (t) => kwSong(t) : webSong),
    page,
    (album ? main?.songnum : main?.total) ?? detail?.total,
    rows.length
  )
  if (main && Array.isArray(detail?.musicList)) repairRows(result.songs, rows, asRows(detail.musicList))
  if (!album) return result
  const art = clean(main?.pic || main?.img)
  const url = art && !/^https?:|^\/\//.test(art) ? 'https://img4.kuwo.cn/star/albumcover/' + art : art
  const singers = kwArtists(main?.artist ? main : detail || {})
  return withAlbum(result, 'KW', id, {
    id,
    name: main?.name || main?.album || main?.title || detail?.album,
    by: singers.credits,
    owner: singers.credits.length === 1 ? singers.credits[0].id : undefined,
    text: main?.info || detail?.albuminfo,
    company: main?.company,
    language: main?.lang || detail?.lang,
    published: main?.pub || detail?.releaseDate,
    tags: main?.tag,
    plays: detail?.playCnt,
    image: albumCover(url, detail?.pic)
  })
}

// The search endpoint often has no release for live versions and covers.
// Never query by title or make a detail request for each unassigned track.
export async function repairAlbums(rows: Local[], signal: AbortSignal) {
  const groups = new Map<string, Local[]>()
  for (const t of rows) {
    const album = kwId(t.remote?.releaseId)
    if (!album || t.source !== 'KW' || t.video || t.remote?.albumThumbUrl) continue
    if (!groups.has(album)) groups.set(album, [])
    groups.get(album)!.push(t)
  }
  await supplement([...groups].slice(0, 4), signal, async ([id, items], budget) => {
    const row = await collection(id, true, 1, 1, budget)
    const cover = albumCover(row.pic)
    if (!cover) return
    budget.throwIfAborted()
    for (const t of items) if (t.remote && kwId(t.remote.releaseId) === id) t.remote.albumThumbUrl ||= cover
  })
}
