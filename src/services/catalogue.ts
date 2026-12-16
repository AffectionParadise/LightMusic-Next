import { recommendationParam } from '../shared/recommendations'
import JSON5 from 'json5'
import { body, json, clean, names, credits, obj, field, remoteTrack, rowsOf } from './remote'
import type { Entity, Local } from '../shared/model'
import type { BrowseKind } from '../shared/catalogue'
import { picture } from '../shared/picture'
export { picture }

export type Results = import('../shared/comments').CommentPage & {
  items: Entity[]
  songs: Local[]
  categories?: string[]
  photos?: import('../shared/model').GalleryPhoto[]
  failed?: string[]
}
export type Row = Record<string, unknown>
export type Context = { source: string; kind: BrowseKind; term: string; page: number; signal: AbortSignal }
export type Mapping = (item: Row) => [unknown, unknown, unknown?, unknown?]
export const get = async (url: string, signal: AbortSignal) => obj(json(await body(url, signal)))
export const asRows = (data: unknown) => {
  if (!Array.isArray(data)) throw Error('schema')
  return rowsOf(data)
}
export function tiles(source: string, kind: Entity['kind'], data: unknown, map: Mapping): Results {
  const items: Entity[] = []
  const unique = new Set<string>()
  for (const t of asRows(data)) {
    const [key, title, by, art] = map(t)
    const id = clean(key),
      name = clean(title)
    if (!/^[\w-]{1,120}$/.test(id) || !name || unique.has(id)) continue
    unique.add(id)
    const image =
      source === 'ME' && typeof art === 'string' && /^\/?(?:covers|sound|avatars|album|fm)\//.test(art)
        ? new URL(art, 'https://static.missevan.com/').href
        : art
    items.push({ source, kind, id, name, by: names(by), image: picture(image) })
    if (items.length >= 120) break
  }
  return { items, songs: [] }
}
export function tracks(data: unknown, map: (t: Row) => Local[]): Results {
  return { items: [], songs: asRows(data).slice(0, 1000).flatMap(map) }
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
  const pull = async (path: string) => {
    const r = await get(api + path + (path.includes('?') ? '&' : '?') + 'pagesize=30&page=' + page, signal)
    if (r.status !== 1) throw Error('schema')
    return Array.isArray(r.data) ? r.data : obj(r.data).info
  }
  if (kind === 'rank')
    return tiles('KG', 'rank', await pull('v3/rank/list?version=9108&plat=0&showtype=2'), (t) => [
      t.rankid,
      t.rankname,
      t.update_frequency,
      t.imgurl || t.banner7url || t.img_9
    ])
  const search = '?keyword=' + encodeURIComponent(term)
  if (kind === 'hot' || kind === 'recommended' || kind === 'playlist') {
    const list =
      kind === 'playlist'
        ? await pull('v3/search/special' + search)
        : kind === 'hot'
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
  if (kind === 'singers' || kind === 'artist')
    return tiles(
      'KG',
      'artist',
      await pull(
        kind === 'artist'
          ? 'v3/search/singer' + search
          : 'v5/singer/list?sort=1&sextype=' + sex + '&type=' + area
      ),
      (t) => [t.singerid, t.singername, t.intro, t.imgurl]
    )
  if (kind === 'album' || kind === 'newAlbum')
    return tiles(
      'KG',
      'album',
      await pull(kind === 'album' ? 'v3/search/album' + search : 'v3/album/list'),
      (t) => [t.albumid, t.albumname, t.singername, t.imgurl]
    )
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
  return tracks(list, (t) => {
    const parts = clean(t.filename).split(' - '),
      hash = clean(mv ? t.mvhash || t.hash : t.hash)
    const artist = t.singername || t.singer_name || (parts.length > 1 ? parts.shift() : '')
    const title = t.videoname || t.songname || t.song_name || parts.join(' - ')
    const id = mv ? hash : t.album_audio_id || t.audio_id || hash
    return metadata(
      remoteTrack('KG', id, title, artist, mv ? 'MV' : t.album_name || t.albumname, t.duration, mv),
      t.imgurl || obj(t.trans_param).union_cover,
      {
        hash,
        releaseId: mv ? undefined : t.album_id || t.albumid,
        credits: t.singerid ? [{ id: t.singerid, name: artist }] : undefined,
        hqHash: !Number(t.pay_type_320) ? t['320hash'] : undefined,
        hrHash: !Number(t.pay_type_res) ? t.res_hash || t.resHash : undefined,
        sqHash: !Number(t.pay_type_sq) ? t.sqhash : undefined
      }
    )
  })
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
      songId: song.id || song.songid,
      mediaMid: obj(song.file).media_mid || song.strMediaMid,
      payPlay: obj(song.pay).pay_play,
      payDown: obj(song.pay).pay_down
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
  if (kind === 'radioId')
    return tracks(
      (await req('mb_track_radio_svr', 'get_radio_track', { id: Number(term), firstplay: 1, num: 15 }))
        .tracks,
      qqSong
    )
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
  if (kind === 'playlistId')
    return tracks(
      (
        await req('music.srfDissInfo.DissInfo', 'CgiGetDiss', {
          disstid: Number(term),
          onlysong: 1,
          song_begin: begin,
          song_num: 30
        })
      ).songlist,
      qqSong
    )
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
  if (kind === 'artistId')
    return tracks(
      (
        await req('musichall.song_list_server', 'GetSingerSongList', {
          singerMid: term,
          begin,
          num: 30,
          order: 1
        })
      ).songList,
      qqSong
    )
  if (kind === 'albumId')
    return tracks(
      (
        await req('music.musichallAlbum.AlbumSongList', 'GetAlbumSongList', {
          albumMid: term,
          begin,
          num: 30
        })
      ).songList,
      qqSong
    )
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
    const response = await req('music.search.SearchCgiService', 'DoSearchForQQMusicDesktop', {
      query: term,
      page_num: page,
      num_per_page: 30,
      search_type: types[kind as keyof typeof types]
    })
    res = response.body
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
  if (kind === 'lyricSearch')
    return tracks(field(res, 'song', 'list') || field(res, 'lyric', 'list'), qqSong)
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
  const id = clean(t.id || t.musicrid || t.musicId || t.DC_TARGETID || t.MUSICRID).replace(/^MUSIC_/, '')
  if (mv && !(Number(t.MVFLAG) > 0 || t.MVPIC || t.hasmv === 1)) return []
  const art = clean(t.web_albumpic_short || t.albumpic || t.PICPATH)
  return metadata(
    remoteTrack(
      'KW',
      id,
      t.SONGNAME || t.NAME || t.name || t.songName,
      t.ARTIST || t.artist,
      mv ? 'MV' : t.ALBUM || t.album,
      t.DURATION || t.song_duration || t.duration,
      mv
    ),
    (mv && (picture(t.MVPIC) || picture(t.pic))) ||
      (art.startsWith('http') ? art : art ? 'https://img4.kuwo.cn/star/albumcover/' + art : ''),
    {
      releaseId: mv ? undefined : t.ALBUMID || t.albumid,
      credits: [{ id: t.ARTISTID || t.artistid, name: t.ARTIST || t.artist }],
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
      'https://kuwo.cn/api/www/music/mvList?pid=' +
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
  if (kind === 'playlistId')
    return tracks(
      (
        await fetchKW(
          'https://nplserver.kuwo.cn/pl.svc?op=getlistinfo&pid=' +
            term +
            slice +
            '&encode=utf8&keyset=pl2012&identity=kuwo&pcmp4=1&vipver=MUSIC_9.0.5.0_W1&newver=1'
        )
      ).musiclist,
      (t) => kwSong(t)
    )
  if (kind === 'albumId')
    return tracks((await fetchKW(api + '&stype=albuminfo&albumid=' + term)).musiclist, (t) => kwSong(t))
  if (kind === 'artistId')
    return tracks((await fetchKW(api + '&ft=music&artistid=' + term)).abslist, (t) => kwSong(t))
  const data = await fetchKW(
    api + '&client=kt&all=' + encodeURIComponent(term) + '&ft=' + (kind === 'mv' ? 'music&hasmv=1' : kind)
  )
  if (kind === 'playlist')
    return tiles('KW', 'playlist', data.abslist, (t) => [
      t.playlistid || t.DC_TARGETID,
      t.name,
      t.nickname,
      t.pic
    ])
  if (kind === 'artist')
    return tiles('KW', 'artist', data.abslist, (t) => [t.ARTISTID, t.ARTIST, t.ALIAS, t.PICPATH])
  if (kind === 'album')
    return tiles('KW', 'album', data.albumlist, (t) => [t.albumid, t.name || t.album, t.artist, t.pic])
  return tracks(data.abslist, (t) => kwSong(t, true))
}
