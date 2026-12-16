import { kugouAuthors } from './remote'
import { catalogueQuality } from './catalogueQuality'
import { qqSearch } from './searchApi'
import { mvBinding } from './mvBinding'
import { kgCatalogue } from './kgCatalogue'
import { withAlbum } from './collectionInfo'
import { recommendationParam } from '../shared/recommendations'
import JSON5 from 'json5'
import { body, json, clean, names, credits, obj, field, remoteTrack, rowsOf } from './remote'
import type { Entity, Local, LyricHit } from '../shared/model'
import { lyricHit } from './lyricSearch'
import type { BrowseKind } from '../shared/catalogue'
import { picture } from '../shared/picture'
export { picture }

export type Results = import('../shared/comments').CommentPage & {
  items: Entity[]
  album?: import('../shared/playlist').PlaylistInfo
  songs: Local[]
  lyricHits?: Record<string, LyricHit>
  categories?: string[]
  photos?: import('../shared/model').GalleryPhoto[]
  failed?: string[]
}
export type Row = Record<string, unknown>
export type Context = { source: string; kind: BrowseKind; term: string; page: number; signal: AbortSignal }
type TileDetails = Pick<Entity, 'trackCount' | 'creatorId' | 'userStats'>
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
      name = clean(title)
    if (!/^[\w-]{1,120}$/.test(id) || !name || unique.has(id)) continue
    unique.add(id)
    const image =
      source === 'ME' && typeof art === 'string' && /^\/?(?:covers|sound|avatars|album|fm)\//.test(art)
        ? new URL(art, 'https://static.missevan.com/').href
        : art
    items.push({ source, kind, id, name, by: names(by), image: picture(image), ...details })
    if (items.length >= 120) break
  }
  return { items, songs: [] }
}
export function tracks(data: unknown, map: (t: Row) => Local[]): Results {
  return { items: [], songs: asRows(data).slice(0, 1000).flatMap(map) }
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
  for (const t of rows) Object.assign(t.remote!, attrs, { albumThumbUrl: picture(cover) })
  return rows
}
export function seconds(d: unknown) {
  const a = String(d || 0).split(':')
  return a.length <= 3 ? a.reduce((x, n) => x * 60 + Number(n), 0) : 0
}
export async function kugou({ kind, term, page, signal }: Context): Promise<Results> {
  const param = recommendationParam('KG', kind, term)
  const [sex, area] = param.split(' ')
  const api = 'https://mobiles.kugou.com/api/'
  if (kind === 'mvTop') {
    // Channel 91 contains MVs. sort=1 orders by publication, unlike the
    // editorial feed. Its duration is milliseconds, unlike v3/search/mv.
    const r = await get(
      api + 'v5/video/list?sort=1&id=' + (param || '91') + '&pagesize=30&page=' + page,
      signal
    )
    if (r.status !== 1) throw Error('schema')
    const data = obj(r.data)
    const seen = new Set<string>()
    const now = Date.now()
    const result = tracks(data.info, (t) => {
      const hash = clean(t.mvhash).toLowerCase()
      const published = clean(t.publish).replace(' ', 'T')
      if (!/^[a-f0-9]{32}$/.test(hash) || seen.has(hash)) return []
      if (published && Date.parse(published + '+08:00') > now) return []
      const singers = rowsOf(t.authors)
        .map((a) => ({ name: clean(a.singername), id: clean(a.singerid) }))
        .filter((a) => a.name)
      const artist = singers.length ? singers : t.singername
      const rows = remoteTrack('KG', hash, t.videoname, artist, 'MV', Number(t.duration) / 1000, true)
      if (rows.length) seen.add(hash)
      return metadata(rows, t.img || t.imgurl, { hash, credits: singers })
    })
    const total = Number(data.total)
    if (Number.isSafeInteger(total) && total > 0) result.more = page * 30 < total
    return result
  }
  let resultCount: unknown
  const pull = async (path: string) => {
    const host = kind === 'mv' ? 'https://msearch.kugou.com/api/' : api
    const r = await get(host + path + (path.includes('?') ? '&' : '?') + 'pagesize=30&page=' + page, signal)
    if (r.status !== 1) throw Error('schema')
    resultCount = obj(r.data).total
    return Array.isArray(r.data) ? r.data : obj(r.data).info
  }
  if (kind === 'rank')
    return tiles('KG', 'rank', await pull('v3/rank/list?version=9108&plat=0&showtype=2'), (t) => [
      t.rankid,
      t.rankname,
      t.update_frequency,
      t.imgurl || t.banner7url || t.img_9
    ])
  if (kind === 'artist' || kind === 'playlist' || kind === 'album' || kind === 'lyricSearch') {
    const name = { artist: 'author', playlist: 'special', album: 'album', lyricSearch: 'lyric' }[kind]
    const data = await kgCatalogue(
      '/v1/search/' + name,
      signal,
      { platform: 'AndroidFilter', keyword: term, page: String(page), pagesize: '30', category: '1' },
      undefined,
      'complexsearch.kugou.com'
    )
    const result =
      kind === 'lyricSearch'
        ? lyricTracks(
            data.lists,
            term,
            (t) => [t.Lyric, t.FullLyric],
            (t) =>
              metadata(
                remoteTrack(
                  'KG',
                  t.MixSongID || t.ID || t.FileHash,
                  t.SongName,
                  t.SingerName,
                  t.AlbumName,
                  t.TimeLength || t.Duration
                ),
                t.Image,
                {
                  mvId: mvBinding('KG', t),
                  hash: t.FileHash,
                  hqHash: obj(t.HQ).Hash,
                  sqHash: obj(t.SQ).Hash,
                  hrHash: obj(t.Res).Hash,
                  releaseId: t.AlbumID,
                  credits: rowsOf(t.Singers).map((s) => ({ id: s.ID || s.id, name: s.Name || s.name }))
                }
              )
          )
        : tiles('KG', kind, data.lists, (t) =>
            kind === 'artist'
              ? [t.AuthorId, t.AuthorName, t.Auxiliary, t.Avatar]
              : kind === 'album'
                ? [t.albumid, t.albumname, t.singer, t.img]
                : [
                    /^[1-9]\d*$/.test(clean(t.specialid)) ? t.specialid : t.gid,
                    t.specialname,
                    t.nickname,
                    t.img
                  ]
          )
    return {
      ...result,
      more: data.total != null ? page * 30 < Number(data.total) : asRows(data.lists).length >= 30
    }
  }
  if (kind === 'playlistId' && !/^\d+$/.test(term)) {
    const info = await get(
      api +
        'v5/special/info_v2?specialid=0&global_specialid=' +
        encodeURIComponent(term) +
        '&srcappid=2919',
      signal
    )
    const mapped = obj(info.data)
    if (mapped.global_specialid != null && clean(mapped.global_specialid) !== term) throw Error('schema id')
    const numeric = clean(mapped.specialid)
    if (/^[1-9]\d*$/.test(numeric) && Number(info.status ?? 1) === 1) term = numeric
  }
  const search = '?version=9108&sver=2&keyword=' + encodeURIComponent(term)
  if (kind === 'hot' || kind === 'recommended') {
    const list =
      kind === 'hot'
        ? field(
            await get('https://m.kugou.com/plist/index&page=' + page + '&json=true', signal),
            'plist',
            'list',
            'info'
          )
        : field(await get('https://m.kugou.com/?json=true', signal), 'special', 'list', 'info')
    return tiles('KG', 'playlist', list, (t) => [
      t.specialid,
      t.specialname,
      t.username || t.nickname || t.singername,
      t.imgurl
    ])
  }
  if (kind === 'singers')
    return tiles(
      'KG',
      'artist',
      await pull('v5/singer/list?sort=1&sextype=' + sex + '&type=' + area),
      (t) => [t.singerid, t.singername, t.intro, t.imgurl]
    )
  if (kind === 'newAlbum')
    return tiles('KG', 'album', await pull('v3/album/list'), (t) => [
      t.albumid,
      t.albumname,
      t.singername,
      t.imgurl
    ])
  // Java favorites store global collection IDs, while web results mostly
  // supply numeric special IDs. Sending one as the other returns a wrong list.
  if (kind === 'playlistId' && !/^\d+$/.test(term)) {
    if (!/^[a-z0-9_-]{1,80}$/i.test(term)) throw Error('id')
    const r = await get(
      'https://pubsongscdn.tx.kugou.com/v2/get_other_list_file?specialid=0&need_sort=1&module=CloudMusic&type=1&area_code=1&global_collection_id=' +
        term +
        '&page=' +
        page +
        '&pagesize=30',
      signal
    )
    if (Number(r.status) !== 1) throw Error(Number(r.error_code) === 20010 ? 'restricted' : 'schema')
    const data = obj(r.data)
    if (data.global_collection_id != null && String(data.global_collection_id) !== term)
      throw Error('schema id')
    const entries = asRows(data.info)
    const found = tracks(entries, (t) => {
      const album = obj(t.albuminfo)
      const authors = kugouAuthors(t.authors || t.singerinfo)
      const artists = authors.length ? authors : t.singername
      const hash = clean(t.hash)
      return metadata(
        remoteTrack('KG', t.mixsongid || hash, t.name, artists, album.name, Number(t.timelen) / 1000),
        t.cover || album.imgurl || obj(t.trans_param).union_cover,
        { hash, mvId: mvBinding('KG', t), privilege: t.privilege, credits: authors, releaseId: album.id }
      )
    })
    return playlistPage(found, page, data.count, entries.length)
  }
  const routes = {
    rankId: 'v3/rank/song?rankid=' + term,
    rising: 'v3/rank/song?rankid=6666',
    new: 'v3/rank/newsong?type=' + param,
    playlistId: 'v3/special/song?specialid=' + term,
    artistId: 'v3/singer/song?singerid=' + term,
    albumId: 'v3/album/song?albumid=' + term,
    mv: 'v3/search/mv' + search
  }
  const list = await pull(routes[kind as keyof typeof routes])
  const mv = kind === 'mv'
  const found = tracks(list, (t) => {
    const parts = clean(t.filename).split(' - '),
      hash = clean(mv ? t.mvhash || t.hash : t.hash)
    const authors = kugouAuthors(t.authors || t.singerinfo)
    const prefix = parts.length > 1 ? parts.shift() : ''
    const artist = authors.length ? authors : t.singername || t.singer_name || prefix
    const title = t.videoname || t.songname || t.song_name || parts.join(' - ')
    const artistId =
      t.singerid ||
      (kind === 'artistId' && typeof artist === 'string' && !/[、&]|\s\/\s/.test(artist) ? term : undefined)
    const id = mv ? hash : t.album_audio_id || t.audio_id || hash
    return metadata(
      remoteTrack('KG', id, title, artist, mv ? 'MV' : t.album_name || t.albumname, t.duration, mv),
      t.imgurl || obj(t.trans_param).union_cover,
      {
        hash,
        releaseId: mv ? undefined : t.album_id || t.albumid,
        privilege: mv ? undefined : t.privilege,
        credits: authors.length ? authors : artistId ? [{ id: artistId, name: artist }] : undefined,
        mvId: mv ? undefined : mvBinding('KG', t),
        qualityType: mv ? undefined : catalogueQuality('KG', t),
        hqHash: !Number(t.pay_type_320) ? t['320hash'] : undefined,
        hrHash: !Number(t.pay_type_res) ? t.res_hash || t.resHash : undefined,
        sqHash: !Number(t.pay_type_sq) ? t.sqhash : undefined
      }
    )
  })
  if (kind === 'mv' && resultCount != null) return { ...found, more: page * 30 < Number(resultCount) }
  return kind === 'playlistId' || kind === 'albumId' || kind === 'artistId'
    ? playlistPage(found, page, resultCount, asRows(list).length)
    : found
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
function qqCover(id: unknown, singer = false) {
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
      song.mid || song.songmid,
      song.title || song.name || song.songname,
      song.singer,
      album.title || album.name || song.albumname,
      song.interval
    ),
    qqCover(album.mid || song.albummid),
    {
      credits: credits(song.singer, 'mid'),
      releaseId: album.mid || song.albummid,
      mvId: mvBinding('QQ', song),
      songId: song.id || song.songid,
      qualityType: catalogueQuality('QQ', song),
      mediaMid: obj(song.file).media_mid || song.strMediaMid,
      payPlay: obj(song.pay).pay_play,
      payDown: obj(song.pay).pay_down,
      canDownload: song.canDownload ?? song.can_download,
      // Only retain a positive public download decision for a free, matched recording.
      publicDownloadMid:
        obj(song.pay).pay_down === 0 &&
        obj(song.pay).pay_play === 0 &&
        obj(song.pay).price_track === 0 &&
        obj(song.action).msgdown === 0 &&
        song.status === 0
          ? song.mid || song.songmid
          : undefined
    }
  )
}
export async function tencent({ kind, term, page, signal }: Context): Promise<Results> {
  const param = recommendationParam('QQ', kind, term)
  const [sex, genre, index, area] = param.split(' ').map(Number)
  const begin = (page - 1) * 30
  const req = (module: string, method: string, param: Row) => qqRequest(module, method, param, signal)
  const rank = 'musicToplist.ToplistInfoServer'
  if (kind === 'hot') {
    const data = await req('playlist.PlayListPlazaServer', 'get_playlist_by_tag', {
      id: 10000000,
      sin: begin,
      size: 30,
      order: 5,
      cur_page: page
    })
    return tiles('QQ', 'playlist', data.v_playlist, (t) => [
      t.tid,
      t.title,
      obj(t.creator_info).nick,
      t.cover_url_medium || t.cover_url_big
    ])
  }
  if (kind === 'newRadio') {
    const groups = asRows((await req('pf.radiosvr', 'GetRadiolist', { ct: '24' })).radio_list)
    return tiles(
      'QQ',
      'radio',
      groups.flatMap((g) =>
        rowsOf(g.list)
          .sort((a, b) => Number(String(a.id) === '99') - Number(String(b.id) === '99'))
          .map((t) => ({ ...t, group: g.title }))
      ),
      (t) => [t.id, t.title, t.group, t.pic_url]
    )
  }
  if (kind === 'radioId') {
    // QqRadioInfoReq gets a single changing mix. A second request starts a new one.
    if (page !== 1) return { items: [], songs: [], more: false }
    const batch = await req('mb_track_radio_svr', 'get_radio_track', {
      id: Number(term),
      firstplay: 1,
      num: 15
    })
    const result = tracks(batch.tracks, qqSong)
    return { ...result, total: result.songs.length, more: false }
  }
  if (kind === 'rank')
    return tiles(
      'QQ',
      'rank',
      asRows((await req(rank, 'GetAll', {})).group).flatMap((g) => rowsOf(g.toplist)),
      (t) => [t.topId, t.title, t.updateTime, t.frontPicUrl || t.headPicUrl]
    )
  if (kind === 'rankId' || kind === 'rising')
    return tracks(
      (
        await req(rank, 'GetDetail', {
          topid: kind === 'rising' ? 62 : Number(term),
          offset: begin,
          num: 30
        })
      ).songInfoList,
      qqSong
    )
  if (kind === 'recommended')
    return tiles(
      'QQ',
      'playlist',
      (await req('playlist.HotRecommendServer', 'get_hot_recommend', { async: 1, cmd: 2 })).v_hot,
      (t) => [t.content_id, t.title, t.username || obj(t.creator).nick, t.cover]
    )
  if (kind === 'playlistId') {
    if (!/^[1-9]\d*$/.test(term) || !Number.isSafeInteger(Number(term))) throw Error('id')
    const r = await req('music.srfDissInfo.DissInfo', 'CgiGetDiss', {
      disstid: Number(term),
      onlysong: 1,
      song_begin: begin,
      song_num: 30
    })
    const entries = asRows(r.songlist)
    return playlistPage(
      tracks(entries, qqSong),
      page,
      obj(r.dirinfo).songnum ?? r.total_song_num,
      entries.length
    )
  }
  if (kind === 'new')
    return tracks(
      (await req('newsong.NewSongServer', 'get_new_song_info', { type: Number(param) })).songlist,
      qqSong
    )
  if (kind === 'newAlbum')
    return tiles(
      'QQ',
      'album',
      (
        await req('newalbum.NewAlbumServer', 'get_new_album_info', {
          area: Number(param),
          sin: begin,
          num: 30
        })
      ).albums,
      (t) => [t.mid, t.name, t.singers, qqCover(t.mid)]
    )
  if (kind === 'singers')
    return tiles(
      'QQ',
      'artist',
      (
        await req('Music.SingerListServer', 'get_singer_list', {
          area,
          sex,
          genre,
          index,
          sin: (page - 1) * 80,
          cur_page: page
        })
      ).singerlist,
      (t) => [t.singer_mid, t.singer_name, t.country, t.singer_pic]
    )
  if (kind === 'artistId') {
    const r = await req('musichall.song_list_server', 'GetSingerSongList', {
      singerMid: term,
      begin,
      num: 30,
      order: 1
    })
    if (r.singerMid != null && String(r.singerMid) !== term) throw Error('schema id')
    const entries = asRows(r.songList)
    return playlistPage(tracks(entries, qqSong), page, r.totalNum, entries.length)
  }
  if (kind === 'albumId') {
    const r = await req('music.musichallAlbum.AlbumSongList', 'GetAlbumSongList', {
      albumMid: term,
      begin,
      num: 30
    })
    if (r.albumMid && clean(r.albumMid) !== term) throw Error('schema id')
    const rows = asRows(r.songList)
    return playlistPage(tracks(rows, qqSong), page, r.totalNum, rows.length)
  }
  const mv = (t: Row) =>
    metadata(
      remoteTrack(
        'QQ',
        t.vid || t.v_id,
        t.mvtitle || t.mv_name,
        t.singers || t.singer_name || t.singername,
        'MV',
        t.duration,
        true
      ),
      t.picurl || t.mv_pic_url
    )
  if (kind === 'mvTop')
    return tracks(
      field(
        await get(
          'https://c.y.qq.com/mv/fcgi-bin/getmv_by_tag?format=json&plat=pch5&cmd=shoubo&lan=' + param,
          signal
        ),
        'data',
        'mvlist'
      ),
      mv
    )
  const types = { lyricSearch: 7, artist: 1, album: 2, playlist: 3, mv: 4, user: 8 }
  let res: unknown
  try {
    const response = await qqSearch(term, types[kind as keyof typeof types], page, signal)
    res = field(response, 'req', 'data', 'body')
    if (!res && field(response, 'req', 'data', 'meta', 'sum') === 0)
      return { items: [], songs: [], more: false }
  } catch (e) {
    if (
      page !== 1 ||
      !(e instanceof Error) ||
      e.message !== 'schema 2001' ||
      !['album', 'artist', 'mv'].includes(kind)
    )
      throw e
    const suggestions = await qqSuggestions(term, kind === 'artist' ? 'singer' : kind, signal)
    if (!suggestions.length) throw e
    if (kind === 'mv')
      return tracks(suggestions, (t) => mv({ ...t, mv_name: t.name, singer_name: t.singer }))
    return tiles('QQ', kind === 'artist' ? 'artist' : 'album', suggestions, (t) => [
      t.mid,
      t.name,
      t.singer,
      t.pic
    ])
  }
  if (kind === 'lyricSearch') {
    const songs = field(res, 'song', 'list')
    return lyricTracks(
      Array.isArray(songs) && songs.length ? songs : field(res, 'lyric', 'list') || songs,
      term,
      (t) => [
        t.lyric,
        t.lyric_hilight,
        // QQ's full plain text starts with a title and artist credit.
        typeof t.content === 'string'
          ? t.content.replace(/^[^\r\n]{1,240} - [^\r\n]{1,240}(?:\r?\n|$)/, '')
          : t.content
      ],
      qqSong
    )
  }
  const list = field(res, kind === 'artist' ? 'singer' : kind === 'playlist' ? 'songlist' : kind, 'list')
  if (kind === 'artist')
    return tiles('QQ', 'artist', list, (t) => [
      t.singerMID || t.singer_mid,
      t.singerName || t.singer_name,
      t.country,
      qqCover(t.singerMID, true)
    ])
  if (kind === 'album')
    return tiles('QQ', 'album', list, (t) => [
      t.albumMID || t.album_mid,
      t.albumName || t.album_name,
      t.singerName || t.singer_list,
      t.albumPic || qqCover(t.albumMID)
    ])
  if (kind === 'playlist')
    return tiles('QQ', 'playlist', list, (t) => [
      t.dissid || t.tid,
      t.dissname || t.title,
      obj(t.creator).name,
      t.imgurl || t.cover
    ])
  if (kind === 'user')
    return tiles('QQ', 'user', list, (t) => [t.encrypt_uin, t.title, t.fans_title, t.pic])
  return tracks(list, mv)
}
export function kwSong(t: Row, mv = false) {
  const id = clean(t.DC_TARGETID || t.id || t.musicrid || t.musicId || t.MUSICRID).replace(/^MUSIC_/, '')
  if (mv && !(Number(t.MVFLAG) > 0 || t.MVPIC || t.hasmv === 1)) return []
  const artists = clean(t.ARTIST || t.artist)
    .replace(/\\+u0026/gi, '&')
    .split(/\s*[&＆、]\s*/)
  const artistIds = clean(t.allartistid || t.ALLARTISTID || t.ARTISTID || t.artistid).split(/[,;&|]/)
  const art = clean(t.web_albumpic_short || t.albumpic || t.PICPATH)
  return metadata(
    remoteTrack(
      'KW',
      id,
      t.SONGNAME || t.NAME || t.name || t.songName,
      artists.join('、'),
      mv ? 'MV' : t.ALBUM || t.album,
      t.DURATION || t.song_duration || t.duration,
      mv
    ),
    (mv && (picture(t.MVPIC) || picture(t.pic))) ||
      (art.startsWith('http') ? art : art ? 'https://img4.kuwo.cn/star/albumcover/' + art : ''),
    {
      mvId: mv ? undefined : mvBinding('KW', t, id),
      qualityType: mv ? undefined : catalogueQuality('KW', t),
      releaseId: mv ? undefined : t.ALBUMID || t.albumid,
      credits: artists.map((name, i) => ({ id: artistIds[i] || '', name })),
      payPlay: obj(t.payInfo).play,
      payDown: obj(t.payInfo).download,
      download: t.isdownload
    }
  )
}
export async function kuwo({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind === 'singers') {
    // Only read scalar literals in the public SSR list. Never execute remote scripts.
    const html = await body('https://www.kuwo.cn/singers', signal)
    const block = html.match(/artistList:\[([^\]]{1,180000})\]/)?.[1]
    if (!block) throw Error('schema')
    const singers = Array.from(block.matchAll(/\{([^{}]{1,4000})\}/g), ([, r]) => ({
      id: r.match(/(?:^|,)id:(\d+)/)?.[1],
      name: r.match(/(?:^|,)name:"([^"]+)"/)?.[1],
      pic: r.match(/(?:^|,)pic120:"([^"]+)"/)?.[1]?.replace(/\\u002f|\\\//gi, '/')
    }))
    return tiles('KW', 'artist', singers, (t) => [t.id, t.name, '', t.pic])
  }
  if (kind === 'mvTop') {
    const data = await get(
      'https://wapi.kuwo.cn/api/www/music/mvList?pid=' +
        recommendationParam('KW', kind, term) +
        '&pn=' +
        page +
        '&rn=30&httpsStatus=1',
      signal
    )
    if (data.success === false) throw Error('restricted')
    return tracks(obj(data.data).mvlist, (t) =>
      metadata(remoteTrack('KW', t.id, t.name, t.artist, 'MV', t.duration, true), t.pic)
    )
  }
  const fetchKW = async (url: string) => obj(JSON5.parse(await body(url, signal)))
  const slice = '&pn=' + (page - 1) + '&rn=30'
  if (kind === 'rank')
    return tiles(
      'KW',
      'rank',
      (
        await fetchKW(
          'https://qukudata.kuwo.cn/q.k?op=query&cont=tree&node=2&pn=0&rn=1000&fmt=json&level=2'
        )
      ).child,
      (t) => [t.sourceid, t.name, t.info, t.pic]
    )
  if (kind === 'hot' || kind === 'recommended')
    return tiles(
      'KW',
      'playlist',
      field(
        await fetchKW(
          'https://wapi.kuwo.cn/api/pc/classify/playlist/getRcmPlayList?pn=' +
            page +
            '&rn=30&order=' +
            (kind === 'hot' ? 'hot' : 'new')
        ),
        'data',
        'data'
      ),
      (t) => [t.id, t.name, t.uname, t.img]
    )
  const api = 'https://search.kuwo.cn/r.s?encoding=utf8&rformat=json' + slice
  if (['rankId', 'rising', 'new'].includes(kind))
    return tracks(
      (
        await fetchKW(
          'https://kbangserver.kuwo.cn/ksong.s?from=pc&fmt=json&type=bang&data=content&id=' +
            (kind === 'new' ? '17' : kind === 'rising' ? '93' : term) +
            slice
        )
      ).musiclist,
      (t) => kwSong(t)
    )
  if (kind === 'playlistId') {
    const r = await fetchKW(
      'https://nplserver.kuwo.cn/pl.svc?op=getlistinfo&pid=' +
        term +
        slice +
        '&encode=utf8&keyset=pl2012&identity=kuwo&pcmp4=1&vipver=MUSIC_9.0.5.0_W1&newver=1'
    )
    const entries = asRows(r.musiclist)
    return playlistPage(
      tracks(entries, (t) => kwSong(t)),
      page,
      r.total,
      entries.length
    )
  }
  if (kind === 'albumId') {
    const t = await fetchKW(api + '&stype=albuminfo&albumid=' + term)
    const rows = asRows(t.musiclist)
    const result = playlistPage(
      tracks(rows, (t) => kwSong(t)),
      page,
      t.songnum,
      rows.length
    )
    const art = clean(t.pic || t.img)
    return withAlbum(result, 'KW', term, {
      id: t.albumid,
      name: t.name || t.album || t.title,
      by: t.artist,
      owner: t.artistid,
      text: t.info,
      company: t.company,
      language: t.lang,
      published: t.pub,
      tags: t.tag,
      image: art && !/^https?:|^\/\//.test(art) ? 'https://img4.kuwo.cn/star/albumcover/' + art : art
    })
  }
  if (kind === 'artistId') {
    if (!/^\d+$/.test(term)) throw Error('id')
    // The keyword endpoint with ft=music filters its own hits, truncating
    // artists with large catalogues. artist2music supplies an ordered list.
    const r = await fetchKW(api + '&stype=artist2music&artistid=' + term)
    if (r.pn != null && Number(r.pn) !== page - 1) throw Error('schema page')
    const entries = asRows(r.musiclist)
    const found = tracks(entries, (t) => {
      const ids = clean(t.allartistid || t.artistid)
      if (ids && !ids.split(/\D+/).includes(term)) return []
      return kwSong(t)
    })
    return playlistPage(found, page, r.total, entries.length)
  }
  if (kind === 'playlist') {
    const q = new URLSearchParams({
      all: term,
      pn: String(page - 1),
      rn: '30',
      rformat: 'json',
      encoding: 'utf8',
      ver: 'mbox',
      vipver: 'MUSIC_8.7.7.0_BCS37',
      plat: 'pc',
      devid: '28156413',
      ft: 'playlist',
      pay: '0',
      needliveshow: '0'
    })
    const data = await fetchKW('https://search.kuwo.cn/r.s?' + q)
    return tiles('KW', 'playlist', data.abslist, (t) => [
      t.playlistid || t.DC_TARGETID,
      t.name,
      t.nickname,
      t.pic
    ])
  }
  if (kind !== 'artist' && kind !== 'album' && kind !== 'mv') throw Error('source')
  const type = { artist: 'Artist', album: 'Album', mv: 'Mv' }[kind]
  const data = await get(
    'https://wapi.kuwo.cn/api/www/search/search' +
      type +
      'BykeyWord?key=' +
      encodeURIComponent(term) +
      '&pn=' +
      page +
      '&rn=30&httpsStatus=1',
    signal
  )
  if (data.success === false) throw Error('restricted')
  const d = obj(data.data)
  const result =
    kind === 'artist'
      ? tiles('KW', 'artist', d.list || d.artistList, (t) => [t.id, t.name, t.country, t.pic300 || t.pic])
      : kind === 'album'
        ? tiles('KW', 'album', d.albumList, (t) => [t.albumid, t.album || t.name, t.artist, t.pic])
        : tracks(d.mvlist, (t) =>
            metadata(remoteTrack('KW', t.id, t.name, t.artist, 'MV', t.duration, true), t.pic, {
              credits: [{ id: t.artistid, name: t.artist }]
            })
          )
  return { ...result, more: d.total == null ? undefined : page * 30 < Number(d.total) }
}
