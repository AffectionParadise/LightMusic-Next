import { miguVideos } from './video'
import { artistInfo } from '../../catalogue/artistInfo'
import { supplement } from '../../catalogue/songFields'
import { miguCover, miguInfo, miguPortrait } from '../../catalogue/miguInfo'
import { miguTrack, completeMiguTrack } from './songs'
export { miguTrack }
import { withAlbum } from '../../catalogue/collectionInfo'
import {
  playlistPage,
  resultCount,
  asRows,
  get,
  tiles,
  tracks,
  lyricTracks,
  type Row,
  type Context,
  type Results
} from '../../catalogue/catalogue'
import { miguSearch } from '../../search/searchApi'
import { recommendationParam } from '../../../shared/recommendations'
import { rowsOf, obj, field, clean, responseBytes } from '../../media/remote'
import { lyricHit } from '../../lyrics/lyricSearch'
import type { Local } from '../../../shared/model'

// A small index of public programme pages. Never retain resolved media links or search text.
const directory = new Map<string, { until: number; data: Results }>()
const remember = (ctx: Context, data: Results) => {
  if (
    ![
      'singers',
      'artistId',
      'new',
      'hotSongs',
      'newAlbum',
      'recommended',
      'latestPlaylists',
      'rankId',
      'playlistId',
      'albumId'
    ].includes(ctx.kind) ||
    (!data.items.length && !data.songs.length)
  )
    return
  const term = ctx.kind.endsWith('Id') || ctx.kind === 'singers' ? ctx.term : ''
  const key = [ctx.kind, term, ctx.page].join('/')
  directory.delete(key)
  if (directory.size >= 32) directory.delete(directory.keys().next().value!)
  directory.set(key, { until: Date.now() + 180000, data })
}
const normalize = (s: string) => s.normalize('NFKC').toLowerCase().trim()
async function catalogueMatches(
  kind: string,
  term: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  const query = normalize(term)
  if (!query) return { items: [], songs: [] }
  const words = query.split(/\s+/)
  const matches = (s: string) => words.every((w) => normalize(s).includes(w))
  const load = async (kind: Context['kind'], term = '') => {
    const saved = directory.get([kind, term, 1].join('/'))
    if (saved && saved.until > Date.now()) return saved.data
    return migu({ source: 'MG', kind, term, page: 1, signal })
  }
  const pages = () => [...directory.values()].filter((p) => p.until > Date.now()).map((p) => p.data)
  if (kind === 'song' || kind === 'artist') {
    const cat = /^[\x20-\x7e]+$/.test(query) ? '欧美' : '华语'
    const lists = await Promise.allSettled([
      load('singers', cat + '男'),
      load('singers', cat + '女'),
      ...(kind === 'artist' ? [load('singers', cat + '组合')] : [load('hotSongs')])
    ])
    signal.throwIfAborted()
    if (kind === 'song') {
      const artists = lists
        .flatMap((r) => (r.status === 'fulfilled' ? r.value.items : []))
        .filter((t) => t.kind === 'artist')
      const named = artists.filter((t) => query.includes(normalize(t.name)))
      const featured = lists.flatMap((r) =>
        r.status === 'fulfilled' && r.value.items[0]?.kind === 'artist' ? r.value.items.slice(0, 1) : []
      )
      const chosen = (named.length ? named : featured).slice(0, 2)
      await Promise.allSettled(chosen.map((t) => load('artistId', t.id)))
    }
  } else await load(kind === 'album' ? 'newAlbum' : 'recommended')
  signal.throwIfAborted()
  const start = (page - 1) * 30
  if (kind === 'song') {
    const entries = pages()
      .flatMap((t) => t.songs)
      .filter((t) => matches([t.title, t.artist, t.album].join(' ')))
    const unique = [...new Map(entries.map((t) => [t.id, t])).values()].sort(
      (a, b) => Number(normalize(b.title) === query) - Number(normalize(a.title) === query)
    )
    return {
      items: [],
      songs: unique.slice(start, start + 30).map(markDirectory),
      total: unique.length,
      more: unique.length > start + 30
    }
  }
  const entries = pages()
    .flatMap((t) => t.items)
    .filter((t) => t.kind === kind && matches(t.name + ' ' + (t.by || '')))
  const unique = [...new Map(entries.map((t) => [t.id, t])).values()]
  return {
    items: unique.slice(start, start + 30).map((t) => ({ ...t, catalogueMatch: true })),
    songs: [],
    total: unique.length,
    more: unique.length > start + 30
  }
}
function markDirectory(t: Local): Local {
  return { ...t, remote: { ...t.remote, catalogueMatch: true } }
}
export async function publicMiguResults(
  kind: string,
  term: string,
  page: number,
  signal: AbortSignal,
  error: unknown
) {
  signal.throwIfAborted()
  if (!(error instanceof Error) || !/^HTTP 403$/.test(error.message)) throw error
  const result = await catalogueMatches(kind, term, page, signal).catch(() => undefined)
  signal.throwIfAborted()
  if (!result?.total) throw error
  return result
}
// Migu sometimes returns only title/artist credits in multiLyricStr.
// Use the supplied LRC only for missing hits, with one budget for the page.
async function miguLyricResults(raw: unknown, term: string, signal: AbortSignal) {
  const links = new Map<string, string>()
  const result = lyricTracks(
    raw,
    term,
    (row) => [row.multiLyricStr, obj(row.songItem).multiLyricStr, row.lyric],
    (row) => {
      const songs = miguTrack(row)
      const url = row.lrcUrl ?? obj(row.songItem).lrcUrl
      if (
        typeof url === 'string' &&
        /^https:\/\/d\.musicapp\.migu\.cn\/(?:data\/oss\/resource|prod\/file-service)\/[\w./-]{1,512}$/.test(
          url
        ) &&
        !url.includes('..')
      )
        for (const song of songs) links.set(song.id, url)
      return songs
    }
  )
  const missing = [...links].filter(([id]) => !result.lyricHits[id]).slice(0, 30)
  if (!missing.length) return result
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(1200)])
  let next = 0
  async function worker() {
    while (!deadline.aborted && next < missing.length) {
      const [id, url] = missing[next++]
      try {
        const response = await fetch(url, { signal: deadline, redirect: 'error', credentials: 'omit' })
        const lrc = (await responseBytes(response, 256 * 1024)).toString('utf8')
        const hit = lyricHit(term, lrc)
        if (hit) result.lyricHits[id] = hit
      } catch {
        // A missing lyric must not discard the track or other search results.
        signal.throwIfAborted()
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, missing.length) }, worker))
  return result
}
export async function migu(ctx: Context): Promise<Results> {
  try {
    const data = await miguPage(ctx)
    ctx.signal.throwIfAborted()
    remember(ctx, data)
    return data
  } catch (error) {
    if (!['artist', 'album', 'playlist'].includes(ctx.kind)) throw error
    return publicMiguResults(ctx.kind, ctx.term, ctx.page, ctx.signal, error)
  }
}
async function miguAlbum(id: string, signal: AbortSignal) {
  if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
  for (const type of ['2003', '5']) {
    signal.throwIfAborted()
    const r = await get(
      'https://app.c.nf.migu.cn/v1.0/content/resourceinfo.do?needSimple=01&resourceType=' +
        type +
        '&resourceId=' +
        id,
      signal
    )
    if (String(r.code) !== '000000') throw Error('schema ' + r.code)
    const albums = asRows(r.resource)
    if (!albums.length) continue
    const album =
      albums.find((t) => String(t.albumId) === id) ||
      (albums.length === 1 && albums[0].albumId == null ? albums[0] : undefined)
    if (!album) throw Error('schema id')
    return album
  }
}
const albumArtists = new Map<string, string[]>()
function saveAlbumArtists(album: Row) {
  const id = clean(album.albumId)
  const singers = clean(album.singerId)
    .split('|')
    .filter((s) => /^[1-9]\d{0,22}$/.test(s))
    .slice(0, 2)
  if (!/^\d{1,23}$/.test(id) || !singers.length) return
  if (albumArtists.size >= 200) albumArtists.delete(albumArtists.keys().next().value!)
  albumArtists.set(id, singers)
}
async function indexedAlbum(term: string, signal: AbortSignal): Promise<Results> {
  const artists = albumArtists.get(term) || []
  const parts = await Promise.allSettled(
    artists.map((artist) => migu({ kind: 'artistId', page: 1, source: 'MG', term: artist, signal }))
  )
  signal.throwIfAborted()
  const rows = parts.flatMap((r) => (r.status === 'fulfilled' ? r.value.songs : []))
  const selected = rows.filter((t) => String(t.remote?.releaseId) === term)
  const songs = [...new Map(selected.map((t) => [t.id, markDirectory(t)])).values()]
  return { items: [], songs, more: false }
}
async function miguPage({ kind, term, page, signal }: Context): Promise<Results> {
  const req = async (path: string) => {
    const r = await get('https://app.c.nf.migu.cn/' + path, signal)
    if (String(r.code) !== '000000') throw Error('schema ' + r.code)
    return r
  }
  const slice = '&pageNo=' + page + '&pageSize=30'
  if (kind === 'singers') {
    const data = await req('pc/bmw/singer-index/list/v1.0?tab=' + recommendationParam('MG', kind, term))
    const artists = asRows(obj(data.data).contents)
    return {
      total: artists.length,
      more: page * 30 < artists.length,
      ...tiles('MG', 'artist', artists.slice((page - 1) * 30, page * 30), (t) => [
        t.resId,
        t.txt,
        t.txt2,
        t.img
      ])
    }
  }
  if (kind === 'hotSongs') {
    const ranks = await migu({ kind: 'rank', term: '', page: 1, signal, source: 'MG' })
    const rank = ranks.items.find((t) => /热歌|热榜|最热/.test(t.name)) || ranks.items[0]
    if (!rank) throw Error('schema')
    return migu({ kind: 'rankId', term: rank.id, page, signal, source: 'MG' })
  }
  if (kind === 'newRadio' || kind === 'hotRadio') {
    const data = obj(
      (
        await req(
          kind === 'newRadio'
            ? 'pc/bmw/page-data/music-radio/v1.0?templateVersion=1'
            : 'pc/bmw/music-radio/category/list/v1.0?recommendStatus=1'
        )
      ).data
    )
    const stations =
      kind === 'newRadio'
        ? asRows(data.contents).find((t) => t.title === '时序电台')?.contents
        : Object.values(data).flatMap(rowsOf)
    return tiles('MG', 'radio', stations, (t) => [t.resId, t.txt, t.txt2, t.img])
  }
  if (kind === 'radioId') {
    const r = await req(
      'pc/column/music-radio/scene/song/v3.0?remain=0&actionId=1&radioId=' + term + '&pageNo=' + page
    )
    const data = obj(r.data)
    const rows = asRows(data.songItems)
    // This station refreshes its mix in short batches rather than ordinary 30-song pages.
    return {
      ...tracks(rows, miguTrack),
      more: rows.length > 0 && (data.nextPageNo == null || Number(data.nextPageNo) > page)
    }
  }
  if (kind === 'artistId') {
    const data = await req('MIGUM3.0/bmw/singer/song/v1.0?singerId=' + term + '&pageNo=' + page + '&type=1')
    const rows = asRows(field(data, 'data', 'contents') || data.list).flatMap((t) =>
      Array.isArray(t.contents) ? rowsOf(t.contents) : [t]
    )
    const result = tracks(rows, miguTrack)
    return { ...result, more: result.songs.length >= 50 }
  }
  if (kind === 'mv') {
    const data = await miguSearch(term, kind, page, signal)
    return miguVideos(obj(data.mvSongResultData), page)
  }
  if (kind === 'lyricSearch' || kind === 'artist' || kind === 'album' || kind === 'playlist') {
    const data = await miguSearch(term, kind, page, signal)
    if (kind === 'lyricSearch') {
      const group = obj(data.lyricResultData)
      const list = asRows(group.result)
      return playlistPage(await miguLyricResults(list, term, signal), page, group.totalCount, list.length)
    }
    const category = kind === 'artist' ? 'singer' : kind === 'playlist' ? 'songList' : 'album'
    const group = obj(data[category + 'ResultData'] || data.songlistResultData)
    const list = group.result || group.resultList
    const results = tiles('MG', kind, Array.isArray(list) ? list.flat() : list, (t) => [
      t.id || t.musicListId,
      t.name || t.musicListName,
      t.singers || t.singer || t.userName,
      miguCover(t.musicListPicUrl, t.imgItems, t.img3, t.img, t.cover, t.singerPicUrl, t.singerPicUrls),
      kind === 'artist'
        ? {
            trackCount: resultCount(t.songCount),
            albumCount: resultCount(t.albumCount),
            mvCount: resultCount(t.mvCount)
          }
        : kind === 'playlist'
          ? {
              trackCount: resultCount(t.musicNum),
              creatorId: clean(t.userId) || undefined,
              description: clean(t.intro) || undefined
            }
          : { published: clean(t.publishDate) || undefined, description: clean(t.desc) || undefined }
    ])
    if (kind === 'playlist' && results.items.some((t) => !t.image)) {
      const { playlistInfo } = await import('../../catalogue/playlistInfo')
      await supplement(results.items.filter((t) => !t.image).slice(0, 4), signal, async (item, budget) => {
        const detail = await playlistInfo('MG', item.id, budget)
        if (!budget.aborted && detail.item.id === item.id) item.image = detail.item.image
      })
    }
    if (kind === 'artist') {
      await supplement(
        results.items.filter((t) => !t.image),
        signal,
        async (item, budget) => {
          const { item: detail } = await artistInfo('MG', item.id, budget)
          if (!budget.aborted && detail.id === item.id) item.image = detail.image || miguPortrait(item.id)
        }
      )
    }
    return playlistPage(results, page, group.totalCount, asRows(list).length)
  }
  if (kind === 'rank')
    return tiles(
      'MG',
      'rank',
      asRows(field(await req('pc/bmw/rank/rank-index/v1.0'), 'data', 'contents')).flatMap((t) =>
        rowsOf(t.contents)
      ),
      (t) => [t.rankId, t.rankName, t.rankDesc, t.imageUrl]
    )
  if (kind === 'rankId')
    return tracks(
      field(await req('pc/bmw/rank/rank-info/v1.0?rankId=' + term + slice), 'data', 'contents'),
      miguTrack, { page }
    )
  if (kind === 'new') {
    // Follow the "play all" column behind the nine homepage cards. It already
    // contains recording IDs, credits, play counts and durations for every row.
    try {
      const data = await req('column/column-info/h5/v2.0?columnId=75579758')
      const list = asRows(field(data, 'data', 'columnInfo', 'contents'))
        .filter((t) => Number(t.relationType) === 4001)
        .map((t) => obj(t.objectInfo))
      if (!list.length) throw Error('schema')
      return playlistPage(tracks(list.slice((page - 1) * 30, page * 30), miguTrack), page, list.length)
    } catch (error) {
      signal.throwIfAborted()
      if (page !== 1) throw error
    }
  }
  if (kind === 'newAlbum') {
    const list = asRows(
      field(await req('column/column-info/h5/v2.0?columnId=75577835'), 'data', 'columnInfo', 'contents')
    ).filter((t) => Number(t.relationType) === 4003)
    const result = tiles('MG', 'album', list.slice((page - 1) * 30, page * 30), (r) => {
      const t = obj(r.objectInfo)
      saveAlbumArtists(t)
      return [t.albumId, t.title, t.singer, miguCover(t.imgItems)]
    })
    return { ...result, more: page * 30 < list.length, total: list.length }
  }
  if (kind === 'albumId') {
    // Migu v5 uses 2003 for regular albums. Only digital albums use 5.
    const album = await miguAlbum(term, signal)
    if (!album) return indexedAlbum(term, signal)
    const all = rowsOf(album.songItems)
    const entries = all.slice((page - 1) * 30, page * 30)
    const result = tracks(entries, (t) =>
      miguTrack({
        ...t,
        album: t.album || album.title,
        albumId: term,
        albumImgs: t.albumImgs || album.imgItems
      })
    )
    return withAlbum({ ...result, total: all.length, more: page * 30 < all.length }, 'MG', term, {
      id: album.albumId,
      name: album.title,
      by: clean(album.singer).replace(/\|/g, ' / '),
      owner: album.singerId,
      tracks: album.totalCount,
      image: miguCover(album.imgItems),
      text: album.summary,
      published: album.publishTime || album.publishDate,
      company: album.publishCorp || album.publishCompany,
      language: album.language,
      tags: album.tags
    })
  }
  if (kind === 'playlistId') {
    const data = await req('MIGUM2.0/v1.0/user/queryMusicListSongs.do?musicListId=' + term + slice)
    const entries = asRows(data.list)
    return playlistPage(tracks(entries, miguTrack), page, data.totalCount, entries.length)
  }
  if (kind === 'hot' || kind === 'latestPlaylists') {
    const type = kind === 'hot' ? 1 : 2
    const reply = await req(
      'MIGUM2.0/v2.0/content/getMusicData.do?start=' + page + '&count=30&templateVersion=5&type=' + type
    )
    const data = obj(reply.data)
    const list = asRows(data.contentItemList)[0]
    const entries = asRows(list?.itemList).map((t) => ({ ...t, playNum: rowsOf(t.barList)[0]?.title }))
    const result = tiles('MG', 'playlist', entries, (t) => [
      clean(t.actionUrl).match(/id=(\d+)/i)?.[1],
      t.title,
      t.subTitle,
      miguCover(t.imageUrl)
    ])
    return {
      ...result,
      more:
        !!entries.length && (data.nextPageUrl == null ? entries.length === 30 : !!clean(data.nextPageUrl))
    }
  }
  if (page !== 1) return { items: [], songs: [], more: false }
  const groups = asRows(
    field(await req('pc/bmw/page-data/music-index-show/v2.0?templateVersion=1'), 'data', 'contents')
  )
  const list = groups.flatMap((g) => rowsOf(g.contents))
  if (kind === 'new') {
    const result = tracks(
      list.filter((t) => t.copyrightId && Number(t.resType) === 2).slice(0, 9),
      miguTrack
    )
    await supplement(result.songs, signal, async (song, budget) => {
      const row = await miguInfo(String(song.remote?.id), budget)
      if (!budget.aborted) completeMiguTrack(song, row)
    })
    return { ...result, more: false }
  }
  const result = tiles(
    'MG',
    'playlist',
    list.filter((t) => Number(t.resType) === 2021),
    (t) => [t.resId, t.txt, t.txt2, miguCover(t.img)]
  )
  return { ...result, more: false }
}
