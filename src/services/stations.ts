import { withAlbum } from './collectionInfo'
import { catalogueQuality } from './catalogueQuality'
import {
  playlistPage,
  resultCount,
  userStats,
  asRows,
  get,
  tiles,
  tracks,
  lyricTracks,
  metadata,
  seconds,
  type Row,
  type Context,
  type Results
} from './catalogue'
import { biliAudio } from './biliAudio'
import { biliSearch, miguSearch } from './searchApi'
import { recommendationParam } from '../shared/recommendations'
import { remoteTrack, rowsOf, obj, field, clean, credits, responseBytes } from './remote'
import { lyricHit } from './lyricSearch'
import type { Local } from '../shared/model'

export function miguTrack(entry: Row) {
  const t = { ...entry, ...obj(entry.songItem) }
  const art = t.img || t.img2 || t.img1 || rowsOf(t.albumImgs)[0]?.img
  const artists = rowsOf(t.artists || t.singerList || t.singers)
  const names = clean(t.singer).split('|')
  const ids = clean(t.singerId).split('|')
  return metadata(
    remoteTrack(
      'MG',
      t.copyrightId,
      t.songName || t.txt,
      artists.length ? artists : t.singers || clean(t.singer || t.txt2).replace(/\|/g, ' / '),
      t.album || t.txt3,
      seconds(t.length || t.duration)
    ),
    typeof art === 'string' && art.startsWith('/data/oss/') ? 'https://d.musicapp.migu.cn' + art : art,
    {
      qualityType: catalogueQuality('MG', t),
      contentId: t.contentId,
      vip: t.vip,
      releaseId: t.albumId,
      credits: credits(
        artists.length
          ? artists.map((a) => ({ ...a, id: a.singerId || a.id }))
          : names.map((name, i) => ({ name, id: ids[i] }))
      ),
      canDownload: [t.canDownload, t.isDownload].some(
        (flag) => flag != null && (Number(flag) === 0 || flag === 'false')
      )
        ? 0
        : (t.canDownload ?? t.isDownload),
      mvId: t.mvId
    }
  )
}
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
export async function miguAlbum(id: string, signal: AbortSignal) {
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
  if (kind === 'lyricSearch' || kind === 'artist' || kind === 'album' || kind === 'playlist') {
    const data = await miguSearch(term, kind, page, signal)
    if (kind === 'lyricSearch')
      return miguLyricResults(field(data, 'lyricResultData', 'result'), term, signal)
    const category = kind === 'artist' ? 'singer' : kind === 'playlist' ? 'songList' : 'album'
    const group = obj(data[category + 'ResultData'] || data.songlistResultData)
    const list = group.result || group.resultList
    return tiles('MG', kind, Array.isArray(list) ? list.flat() : list, (t) => [
      t.id || t.musicListId,
      t.name || t.musicListName,
      t.singers || t.singer || t.userName,
      t.musicListPicUrl ||
        t.img ||
        t.cover ||
        rowsOf(t.imgItems || t.singerPicUrls).find((r) => r.imgSizeType === '03')?.img
    ])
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
      miguTrack
    )
  if (kind === 'newAlbum') {
    const list = asRows(
      field(await req('column/column-info/h5/v2.0?columnId=75577835'), 'data', 'columnInfo', 'contents')
    ).filter((t) => Number(t.relationType) === 4003)
    const result = tiles('MG', 'album', list.slice((page - 1) * 30, page * 30), (r) => {
      const t = obj(r.objectInfo)
      saveAlbumArtists(t)
      return [t.albumId, t.title, t.singer, rowsOf(t.imgItems)[0]?.img]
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
      image: rowsOf(album.imgItems)[0]?.img,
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
  if (kind === 'hot') {
    const list = asRows(
      field(
        await req(
          'MIGUM2.0/v2.0/content/getMusicData.do?start=' + page + '&count=30&templateVersion=5&type=1'
        ),
        'data',
        'contentItemList'
      )
    )[0]
    return tiles('MG', 'playlist', list?.itemList, (t) => [
      clean(t.actionUrl).match(/id=(\d+)/i)?.[1],
      t.title,
      t.subTitle,
      t.imageUrl
    ])
  }
  const groups = asRows(
    field(await req('pc/bmw/page-data/music-index-show/v2.0?templateVersion=1'), 'data', 'contents')
  )
  const list = groups.flatMap((g) => rowsOf(g.contents))
  if (kind === 'new')
    return tracks(
      list.filter((t) => t.copyrightId && Number(t.resType) === 2),
      miguTrack
    )
  return tiles(
    'MG',
    'playlist',
    list.filter((t) => Number(t.resType) === 2021),
    (t) => [t.resId, t.txt, t.txt2, t.img]
  )
}

// Java MeRadioInfoReq orders the three episode collections explicitly.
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
      t.albumTitle,
      Number(t.duration) / 1000
    ),
    t.front_cover || t.cover_image || t.cover,
    {
      download: t.download,
      payType: t.pay_type,
      needPay: t.need_pay || t.episode_vip || t.vip,
      releaseId: t.drama_id,
      credits: t.username && t.user_id ? [{ id: t.user_id, name: clean(t.username) }] : undefined
    }
  )
}
export async function missevan({ kind, term, page, signal }: Context): Promise<Results> {
  const req = async (path: string) => {
    const r = await get('https://www.missevan.com/' + path, signal)
    if (r.success === false) throw Error('restricted')
    return r
  }
  const size = '&page_size=30',
    query = encodeURIComponent(term)
  const info = async (path: string) => obj((await req(path)).info)
  const album = (t: Row): [unknown, unknown, unknown, unknown] => [
    t.id,
    t.title,
    t.username,
    t.front_cover || t.cover_image
  ]
  if (kind === 'rank')
    return tiles('ME', 'rank', (await req('mobileWeb/albumList')).info, (t) => album(obj(t.album)))
  if (kind === 'recommended') return tiles('ME', 'playlist', (await info('site/homepage')).albums, album)
  if (kind === 'hot')
    return tiles('ME', 'playlist', (await req('explore/tagalbum?order=hot&p=' + page + size)).albums, album)
  if (kind === 'program') return tracks(obj((await info('site/homepage')).sounds).day3, sound)
  if (kind === 'playlistId' || kind === 'rankId') {
    const data = await info('sound/soundalllist?albumid=' + term)
    if (Number(obj(data.album).is_private)) throw Error('restricted')
    const all = asRows(data.sounds)
    const rows = all.slice((page - 1) * 30, page * 30)
    return playlistPage(tracks(rows, sound), page, all.length, rows.length)
  }
  if (kind === 'userId' || kind === 'userHotId') {
    const data = await info(
      'person/getusersound?order=' +
        (kind === 'userHotId' ? 1 : 0) +
        '&user_id=' +
        term +
        '&p=' +
        page +
        size
    )
    const list = asRows(data.Datas)
    return playlistPage(
      tracks(list, (t) => sound({ ...t, user_id: t.user_id || term })),
      page,
      obj(data.pagination).count,
      list.length
    )
  }
  if (kind === 'user' || kind === 'artist' || kind === 'singers') {
    const data = await info(
      kind === 'singers'
        ? 'organization/getseiys?p=' + page + size
        : 'sound/getsearch?type=' + (kind === 'user' ? 1 : 4) + '&p=' + page + size + '&s=' + query
    )
    return tiles('ME', kind === 'user' ? 'user' : 'artist', data.Datas, (t) => [
      t.id,
      t.username || t.name,
      t.userintro || t.profile,
      t.avatar2 || t.avatar || t.icon,
      kind === 'user'
        ? {
            userStats: {
              fans: resultCount(t.fansnum),
              following: resultCount(t.follownum),
              works: resultCount(t.soundnum)
            }
          }
        : undefined
    ])
  }
  if (kind === 'radioId') {
    const data = await info('dramaapi/getdrama?drama_id=' + term)
    const all = dramaEpisodes(data, term)
    const list = all.slice((page - 1) * 30, page * 30)
    const drama = obj(data.drama)
    return playlistPage(
      tracks(list, (t) =>
        sound({
          ...t,
          soundstr: t.name || t.soundstr,
          cover: t.cover || drama.cover,
          albumTitle: drama.name,
          drama_id: term
        })
      ),
      page,
      all.length,
      list.length
    )
  }
  const actor = kind === 'artistId'
  const response = actor
    ? await info('dramaapi/cvinfo?cv_id=' + term + '&page=' + page + size)
    : await info(
        (kind === 'radio'
          ? 'dramaapi/search?s=' + query
          : 'dramaapi/filter?order=' + (kind === 'newRadio' ? 2 : 1)) +
          '&page=' +
          page +
          size
      )
  if (actor && obj(response.cv).id != null && String(obj(response.cv).id) !== term) throw Error('schema id')
  const group = actor ? obj(response.dramas) : response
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

import { radioGroups, rankedRadio } from './radioGroups'
export async function ximalaya(ctx: Context): Promise<Results> {
  if (ctx.kind !== 'hotRadio') return xmPage(ctx)
  const dynamic = await radioGroups(ctx.signal)
  if (dynamic.has(ctx.term)) {
    const row = dynamic.get(ctx.term)!
    const result = await rankedRadio(row, ctx.page, ctx.signal)
    return { ...result, categories: [...dynamic.keys()] }
  }
  return { ...(await xmPage(ctx)), categories: [...dynamic.keys()] }
}
async function xmPage({ kind, term, page, signal }: Context): Promise<Results> {
  const req = async (path: string) => {
    const r = await get('https://www.ximalaya.com/revision/' + path, signal)
    if (r.ret !== 200 || obj(r.data).riskLevel) throw Error('restricted')
    return obj(r.data)
  }
  const group = recommendationParam('XM', kind, term)
  if (kind === 'hotRadio' && group) {
    const data = await req(
      'metadata/v2/channel/albums?groupId=' + group + '&pageNum=' + page + '&pageSize=30&sort=1&metadata='
    )
    const result = tiles('XM', 'radio', data.albums, (t) => {
      const cover = clean(t.albumCoverPath)
      return [
        t.albumId,
        t.albumTitle,
        t.albumUserNickName,
        cover && !/^https?:/i.test(cover) ? 'https://imagev2.xmcdn.com/' + cover.replace(/^\/+/, '') : cover
      ]
    })
    return {
      ...result,
      more: typeof data.hasMore === 'boolean' ? data.hasMore : result.items.length === 30
    }
  }
  if (kind === 'hotRadio')
    return tiles(
      'XM',
      'radio',
      (
        await req(
          'category/queryCategoryPageAlbums?category=yinyue&subcategory=&meta=&sort=0&page=' +
            page +
            '&perPage=30&useCache=false'
        )
      ).albums,
      (t) => [t.albumId, t.title, t.nickname, t.coverPath]
    )
  const album = kind === 'radioId' || kind === 'radioDescId'
  if (album || kind === 'userId' || kind === 'userDescId') {
    const data = await req(
      album
        ? 'album/v1/getTracksList?sort=' +
            (kind === 'radioDescId' ? 1 : 0) +
            '&albumId=' +
            term +
            '&pageNum=' +
            page +
            '&pageSize=30'
        : 'user/track?uid=' +
            term +
            '&orderType=' +
            (kind === 'userId' ? 1 : 2) +
            '&page=' +
            page +
            '&pageSize=30&keyWord='
    )
    if (!album && data.page != null && Number(data.page) !== page) throw Error('schema page')
    const list = asRows(data.tracks || data.trackList || data.list)
    if (album && list.some((t) => t.albumId != null && String(t.albumId) !== term)) throw Error('schema id')
    if (!album && list.some((t) => t.anchorUid != null && String(t.anchorUid) !== term))
      throw Error('schema id')
    const result = tracks(list, (t) => {
      const host = clean(t.nickname || t.anchorName)
      return metadata(
        remoteTrack(
          'XM',
          t.trackId || t.id,
          t.title || t.trackName,
          host,
          t.albumTitle,
          t.duration ?? t.length
        ),
        t.coverPath || t.cover || t.albumCoverPath || t.coverSmall || t.coverMiddle || t.coverLarge,
        {
          credits: host ? [{ id: t.anchorUid || t.anchorId || t.uid, name: host }] : undefined,
          releaseId: t.albumId ?? (album ? term : undefined),
          isPaid: t.isPaid,
          canDownload: t.canDownload
        }
      )
    })
    return playlistPage(result, page, data.trackTotalCount ?? data.totalCount, list.length)
  }
  const core = kind === 'radio' ? 'album' : 'user'
  const data = await req(
    'search/main?kw=' +
      encodeURIComponent(term) +
      '&core=' +
      core +
      '&condition=relation&spellchecker=true&device=iPhone&rows=30' +
      (core === 'album' ? '&fq=&paidFilter=false' : '') +
      '&page=' +
      page
  )
  return tiles('XM', kind === 'radio' ? 'radio' : 'user', obj(data[core]).docs, (t) => [
    t.id || t.uid,
    t.title || t.nickname,
    t.intro,
    t.coverPath || t.avatarPath
  ])
}

export async function bilibili({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'partsId') {
    if (!/^BV[a-zA-Z0-9]{1,40}$/.test(term)) throw Error('id')
    const r = await get('https://api.bilibili.com/x/player/pagelist?bvid=' + term, signal)
    if (r.code !== 0) throw Error('schema ' + r.code)
    const rows = asRows(r.data).filter(
      (t) => /^[1-9]\d{0,22}$/.test(String(t.cid)) && /^[1-9]\d{0,4}$/.test(String(t.page))
    )
    const start = (page - 1) * 30
    return {
      ...tracks(rows.slice(start, start + 30), (t) =>
        remoteTrack(
          'BI',
          term + '_p' + t.page + '_' + t.cid,
          'P' + t.page + ' · ' + (clean(t.part) || term),
          '',
          term,
          seconds(t.duration),
          true
        )
      ),
      total: rows.length,
      more: start + 30 < rows.length
    }
  }
  if (['recommended', 'hot', 'allPlaylists', 'playlistId'].includes(kind))
    return biliAudio({ kind, term, page, signal, source: 'BI' })
  const region = recommendationParam('BI', kind, term)
  const r =
    kind === 'mvTop'
      ? await get(
          'https://api.bilibili.com/x/web-interface/' +
            (region ? 'ranking/v2?type=all&rid=' + region : 'popular?ps=20&pn=' + page),
          signal
        )
      : await biliSearch(term, kind === 'user' ? 'user' : 'mv', page, signal)
  if (r.code !== 0) throw Error('schema ' + r.code)
  const data = obj(r.data)
  if (kind === 'user') {
    const users = tiles('BI', 'user', data.result, (t) => [
      t.mid,
      t.uname,
      t.usign,
      t.upic,
      { userStats: userStats('BI', t) }
    ])
    const pages = resultCount(data.numPages)
    const total = resultCount(data.numResults)
    return {
      ...users,
      total,
      more:
        pages != null
          ? page < pages
          : total != null
            ? page * (resultCount(data.pagesize) || 20) < total
            : undefined
    }
  }
  const videos = asRows(data.list || data.result)
  const result = tracks(region ? videos.slice((page - 1) * 30, page * 30) : videos, (t) =>
    metadata(
      remoteTrack('BI', t.bvid, t.title, t.author || obj(t.owner).name, 'MV', seconds(t.duration), true),
      t.pic,
      { credits: [{ id: t.mid || obj(t.owner).mid, name: t.author || obj(t.owner).name }] }
    )
  )
  return region ? { ...result, total: videos.length, more: page * 30 < videos.length } : result
}

export async function lizhi({ kind, term, page, signal }: Context): Promise<Results> {
  const api = 'https://www.lizhinb.com/api/v1/'
  if (kind === 'mvTop')
    return tracks((await get(api + 'videos?page=' + page + '&limit=24', signal)).items, (t) =>
      metadata(remoteTrack('LZ', t.slug || t.id, t.title, '李志', 'MV', 0, true), t.image)
    )
  if (kind === 'newAlbum' || kind === 'album') {
    const data = asRows((await get(api + 'music/albums?per_page=30&page=' + page, signal)).items)
    return tiles(
      'LZ',
      'album',
      data.filter((t) => kind === 'newAlbum' || clean(t.title).toLowerCase().includes(term.toLowerCase())),
      (t) => [t.slug || t.id, t.title, t.artist || '李志', t.image]
    )
  }
  const data = await get(api + 'music/albums/' + term, signal)
  const album = obj(data.album),
    list = asRows(data.tracks)
  const result = tracks(list.slice((page - 1) * 30, page * 30), (t) =>
    metadata(
      remoteTrack(
        'LZ',
        t.id || t.track_id,
        t.title,
        t.artist || '李志',
        t.album || obj(data.album).title,
        t.seconds || t.duration
      ),
      t.image,
      { slug: t.slug }
    )
  )
  return withAlbum({ ...result, total: list.length, more: page * 30 < list.length }, 'LZ', term, {
    id: album.slug === term || String(album.id) === term ? term : album.slug,
    name: album.title,
    by: album.artist || '李志',
    published: album.year,
    tracks: album.trackCount,
    image: album.image,
    text: album.description,
    tags: album.categories
  })
}
