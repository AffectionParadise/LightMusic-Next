import { withAlbum } from '../../catalogue/collectionInfo'
import { qiDirectory, qiId } from '../../catalogue/qiDirectory'
import { qiCards, qiPage } from '../../catalogue/qiCards'
import { recommendationParam } from '../../../shared/recommendations'
import { asRows, tiles, tracks, type Context, type Results, type Row } from '../../catalogue/catalogue'
import { clean, obj, rowsOf } from '../../media/remote'
import {
  qiDetails,
  qiMissing,
  qiTrack,
  qiVideoInfo,
  qiVideoRecord,
  repairSongs,
  repairVideos
} from './tracks'

function single(result: Results): Results {
  return { ...result, more: false }
}

function chartId(row: Row) {
  const id = String(row.bdid)
  return /^[1-9]\d{0,18}$/.test(id) ? id : undefined
}

async function charts(signal: AbortSignal) {
  return asRows((await qiDirectory('bd/category', {}, signal)).data)
}

async function banners(signal: AbortSignal) {
  const rows = asRows(obj((await qiDirectory('banner/list', {}, signal)).data).result)
  const albums: Row[] = [],
    ids = new Set<string>(),
    videos = new Set<string>()
  for (const row of rows.slice(0, 30)) {
    const id = row.jumpLinkOutput
    if (typeof id !== 'string') continue
    const type = String(row.jumpType)
    if (type === '2' && /^P\d{1,24}$/.test(id))
      albums.push({ albumAssetCode: id, title: row.title, pic: row.pic })
    if (type === '5' && /^T\d{1,24}$/.test(id)) ids.add(id)
    if (type === '6' && /^V\d{1,24}$/.test(id)) videos.add(id)
  }
  const result = qiCards('album', albums)
  const songs = await qiDetails([...ids], signal).catch((error) => {
    if (!result.items.length && !videos.size) throw error
    return []
  })
  result.songs = tracks(songs, (row) => qiTrack(row)).songs
  for (const id of [...videos].slice(0, 4)) {
    signal.throwIfAborted()
    const video = await qiVideoInfo(id, signal).catch(() => undefined)
    if (video) result.songs.push(...qiTrack(video, true))
  }
  signal.throwIfAborted()
  return single(result)
}

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'rank')
    return single(
      tiles('QI', 'rank', await charts(signal), (t) => [
        t.bdid,
        t.title,
        t.desc,
        t.pic,
        {
          preview: rowsOf(t.trackList)
            .slice(0, 3)
            .map((row) => clean(row.title))
            .filter(Boolean)
        }
      ])
    )
  if (
    [
      'new',
      'recommended',
      'qiBanners',
      'qiVideos',
      'qiRadio',
      'qiArtists',
      'qiOverview',
      'related'
    ].includes(kind) &&
    page > 1
  )
    return single({ items: [], songs: [] })
  if (kind === 'qiBanners') return banners(signal)
  if (kind === 'related') {
    const id = /^video\.(V\d{1,24})$/.exec(term)?.[1]
    if (!id) throw Error('id')
    const { row } = await qiVideoRecord(id, signal)
    const { trackAssetCode } = row
    const ids = Array.isArray(trackAssetCode)
      ? trackAssetCode.filter((t): t is string => typeof t === 'string' && /^T\d{1,24}$/.test(t))
      : []
    const songs = await qiDetails([...new Set(ids)].slice(0, 30), signal).catch((error) => {
      signal.throwIfAborted()
      if (qiMissing(error)) return []
      throw error
    })
    return single(tracks(songs, (row) => qiTrack(row)))
  }
  if (kind === 'hotSongs') {
    const chart = (await charts(signal)).find((t) => clean(t.title) === '热歌榜' && chartId(t))
    if (!chart) throw Error('schema chart')
    term = String(chart.bdid)
    kind = 'rankId'
  }
  const requested = term
  if (kind === 'albumId') term = await qiId('album', term, signal)
  if (kind === 'artistId') term = await qiId('artist', term, signal)
  const [letter = '', region = '', gender = ''] = recommendationParam('QI', kind, term).split(' ')
  const routes: Record<string, [string, Record<string, string>]> = {
    rankId: ['bd/list', { bdid: term }],
    albumId: ['album/info', { albumAssetCode: term }],
    artistId: ['artist/song', { artistCode: term }],
    playlistId: ['tracklist/info', { id: term }],
    album: ['search', { type: '3', word: term }],
    artist: ['search', { type: '2', word: term }],
    new: ['index', { type: 'song', pageSize: '12' }],
    singers: ['artist/list', { artistFristLetter: letter, artistGender: gender, artistRegion: region }],
    newAlbum: ['album/list', {}],
    recommended: ['index', { type: 'song', pageSize: '12' }],
    hot: ['tracklist/list', {}],
    mvTop: ['video/list', {}],
    qiVideos: ['video/recommend', { pageSize: '8' }],
    qiRadio: ['radio/random', {}],
    qiArtists: ['artist/list', { artistFristLetter: '', artistGender: '', artistRegion: '' }],
    qiOverview: ['search', { type: '0', word: term }]
  }
  if (!Object.hasOwn(routes, kind)) throw Error('unsupported')
  const [path, params] = routes[kind]
  if (!['index', 'album/info', 'radio/random', 'video/recommend'].includes(path))
    Object.assign(params, { pageNo: String(page), pageSize: '30' })
  const r = await qiDirectory(path, params, signal)
  const data = obj(r.data)
  if (kind === 'qiArtists') return single(qiCards('artist', data.recommend))
  if (kind === 'qiOverview') {
    const songs = tracks(rowsOf(data.typeTrack), (row) => qiTrack(row))
    songs.items = [
      ...qiCards('artist', rowsOf(data.typeArtist)).items,
      ...qiCards('album', rowsOf(data.typeAlbum)).items
    ]
    return single(songs)
  }
  if (kind === 'album' || kind === 'newAlbum')
    return qiPage(qiCards('album', data.typeAlbum || data.result), data, page)
  if (kind === 'artist' || kind === 'singers')
    return qiPage(qiCards('artist', data.typeArtist || data.result), data, page)
  if (kind === 'hot') return qiPage(qiCards('playlist', data.result), data, page)
  if (kind === 'recommended') {
    const rows = asRows(r.data)
      .filter((m) => (m.type ? m.type === 'tracklist' : /歌单/.test(clean(m.title || m.module_name))))
      .flatMap((m) => rowsOf(m.result).map((t) => ({ ...t, theme: clean(m.module_name || m.title) })))
    return single(qiCards('playlist', rows))
  }
  const mv = kind === 'mvTop' || kind === 'qiVideos'
  const album = kind === 'albumId'
  const parent = album
    ? data.albumAssetCode
    : kind === 'playlistId'
      ? data.id
      : kind === 'rankId'
        ? data.bdid
        : undefined
  if ((parent != null || (album && requested !== term)) && String(parent) !== term) throw Error('schema id')
  const list =
    kind === 'new'
      ? asRows(r.data)
          .filter((m) => !m.type || m.type === 'song')
          .flatMap((m) => rowsOf(m.result))
          .filter((t) => t.TSID)
      : asRows(data.result || data.trackList)
  if (mv) {
    const result = tracks(list, (t) => qiTrack(t, true))
    await repairVideos(result.songs, signal)
    return kind === 'qiVideos' ? single(result) : qiPage(result, data, page)
  }
  if (album) {
    const rows = list.slice((page - 1) * 30, page * 30).map((t) => ({ ...t, TSID: t.assetId || t.TSID }))
    const details = { ...data, albumAssetCode: term }
    const found = tracks(await repairSongs(rows, signal, details), (t) => qiTrack(t, false, details))
    const artists = rowsOf(data.artist)
    return withAlbum({ ...found, total: list.length, more: page * 30 < list.length }, 'QI', term, {
      id: data.albumAssetCode,
      name: data.title,
      by: data.artist,
      owner: artists.length === 1 ? artists[0].artistCode : undefined,
      image: data.pic,
      text: data.introduce,
      published: data.releaseDate,
      language: data.lang,
      tags: data.genre
    })
  }
  const found = tracks(await repairSongs(list, signal), (row) => qiTrack(row),
    kind === 'rankId' ? { page, position: (t) => t.sort } : undefined)
  if (kind === 'qiRadio') {
    const seen = new Set<string>()
    const songs = found.songs.filter((t) => !seen.has(t.id) && seen.add(t.id))
    return single({ items: [], songs, total: songs.length })
  }
  return path === 'index' ? single(found) : qiPage(found, data, page)
}
