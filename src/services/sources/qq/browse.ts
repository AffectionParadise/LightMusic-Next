import type { AlbumFields } from '../../catalogue/collectionInfo'
import { qqSearch } from '../../search/searchApi'
import { recommendationParam } from '../../../shared/recommendations'
import { clean, obj, field, remoteTrack, rowsOf } from '../../media/remote'
import {
  playlistPage,
  asRows,
  get,
  tiles,
  tracks,
  lyricTracks,
  metadata,
  qqRequest,
  qqSong,
  qqCover,
  qqPlaylistCover,
  picture,
  qqSuggestions,
  type Row,
  type Context,
  type Results
} from '../../catalogue/catalogue'
export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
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
      qqPlaylistCover(t)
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
      (t) => [t.topId, t.title, t.updateTime, picture(t.headPicUrl) || t.frontPicUrl]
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

export async function albumFields(term: string, signal: AbortSignal): Promise<AlbumFields | undefined> {
  const data = await qqRequest(
    'music.musichallAlbum.AlbumInfoServer',
    'GetAlbumDetail',
    { albumMid: term },
    signal
  )
  const t = obj(data.basicInfo)
  if (t.albumMid !== term) return
  const artist = rowsOf(obj(data.singer).singerList)
  return {
    id: t.albumMid,
    name: t.albumName,
    by: artist,
    owner: artist.length === 1 ? artist[0].mid : undefined,
    published: t.publishDate,
    language: t.language,
    company: obj(data.company).name,
    tags: [t.albumType, t.genre],
    text: t.desc,
    image: 'https://y.gtimg.cn/music/photo_new/T002R500x500M000' + term + '.jpg'
  }
}
