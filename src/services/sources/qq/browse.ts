import { entityPlays } from '../../../shared/playCount'
import { extraPage } from './extras'
import { qqVideoRow } from '../../catalogue/qqArtist'
import { qqBatch, qqNumber, verifyDiss, enrich } from '../../catalogue/qqTracks'
import type { AlbumFields } from '../../catalogue/collectionInfo'
import { qqSearch } from '../../search/searchApi'
import { recommendationParam } from '../../../shared/recommendations'
import { clean, names, obj, field, rowsOf } from '../../media/remote'
import { artistNames } from '../../../shared/displayText'
import {
  playlistPage,
  resultCount,
  asRows,
  get,
  tiles,
  tracks,
  lyricTracks,
  qqRequest,
  qqSong,
  qqCover,
  qqPlaylistCover,
  qqPlaylistTile,
  picture,
  qqSuggestions,
  type Row,
  type Context,
  type Results
} from '../../catalogue/catalogue'

async function radioList(signal: AbortSignal) {
  const data = await qqRequest('pf.radiosvr', 'GetRadiolist', { ct: '24' }, signal)
  return tiles(
    'QQ',
    'radio',
    asRows(data.radio_list).flatMap((g) =>
      rowsOf(g.list)
        .sort((a, b) => Number(String(a.id) === '99') - Number(String(b.id) === '99'))
        .map((t) => ({ ...t, group: g.title }))
    ),
    (t) => [t.id, t.title, t.group, t.pic_url]
  )
}

async function radioMix(term: string, signal: AbortSignal) {
  const id = qqNumber(term)
  if (!id) throw Error('id')
  let batch: Row
  try {
    batch = await qqRequest('mb_track_radio_svr', 'get_radio_track', { id, firstplay: 1, num: 15 }, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (!(error instanceof Error) || error.message !== 'schema 700000') throw error
    // 公开电台偶尔返回 700000 且 tracks 为空。私人电台 99 不能用公共推荐代替。
    if (id === 99) throw Error('QQ radio empty')
    const stations = await radioList(signal)
    signal.throwIfAborted()
    if (!stations.items.some((item) => item.id === term)) throw Error('catalogue missing')
    // 旧目录通常不回传编号，只接受目录中存在的编号和明确标为非默认的批次。
    const legacy = await get(
      'https://c.y.qq.com/v8/fcg-bin/fcg_v8_radiosonglist.fcg?format=json&labelid=' + id,
      signal
    )
    signal.throwIfAborted()
    if (legacy.code !== 0 || legacy.subcode !== 0 || legacy.default !== 0 || legacy.data == null)
      throw Error('QQ radio empty')
    if ([legacy.labelid, legacy.id].some((key) => key != null && qqNumber(key) !== id))
      throw Error('schema id')
    const result = tracks(legacy.data, qqSong)
    if (!result.songs.length) throw Error('QQ radio empty')
    return result
  }
  if (batch.id != null && qqNumber(batch.id) !== id) throw Error('schema id')
  return tracks(batch.tracks, qqSong)
}

export async function browse({ kind, term, page, signal }: Context): Promise<Results> {
  if (kind.startsWith('qq') && kind !== 'qqShowSearch')
    return extraPage({ source: 'QQ', kind, term, page, signal })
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
    return tiles('QQ', 'playlist', data.v_playlist, qqPlaylistTile)
  }
  if (kind === 'newRadio') return radioList(signal)
  if (kind === 'radioId') {
    // QqRadioInfoReq 每次取得一份动态混合推荐，再次请求会生成新列表。
    if (page !== 1) return { items: [], songs: [], more: false }
    const result = await radioMix(term, signal)
    return { ...result, total: result.songs.length, more: false }
  }
  if (kind === 'rank')
    return tiles(
      'QQ',
      'rank',
      asRows((await req(rank, 'GetAll', {})).group).flatMap((g) => rowsOf(g.toplist)),
      (t) => [t.topId, t.title, t.updateTime, picture(t.headPicUrl) || t.frontPicUrl]
    )
  if (kind === 'rankId' || kind === 'rising') {
    const topid = kind === 'rising' ? 62 : qqNumber(term)
    if (!topid) throw Error('id')
    const d = await req(rank, 'GetDetail', { topid, offset: begin, num: 30 })
    const info = obj(d.data)
    if (info.topId != null && Number(info.topId) !== topid) throw Error('schema id')
    const positions = rowsOf(info.song)
    const rows = asRows(d.songInfoList ?? (positions.length ? [] : undefined))
    const details = new Map<number, Row>()
    for (const row of rows) {
      const song = obj(row.songInfo || row)
      const id = qqNumber(song.id || song.songid)
      if (id && clean(song.title || song.name || song.songname)) details.set(id, row)
    }
    // songInfoList 是无序详情集合，禁止在来源排名中用无关详情填补不可用歌曲的位置。
    const ranked = positions.some((t) => qqNumber(t.songId) && qqNumber(t.rank))
    const missing = positions.flatMap((t) => {
      const id = qqNumber(t.songId)
      return ranked && id && !details.has(id) ? [String(id)] : []
    })
    if (missing.length) {
      const budget = AbortSignal.any([signal, AbortSignal.timeout(2500)])
      const extra = await qqBatch(missing, true, budget).catch(() => undefined)
      signal.throwIfAborted()
      if (extra && !budget.aborted) for (const [id, song] of extra) details.set(Number(id), song)
    }
    const list = ranked ? positions.map((t) => {
      const id = qqNumber(t.songId)
      return { ...(id && details.get(id)), chartRank: t.rank }
    }) : rows
    const result = playlistPage(tracks(list, qqSong, { page, position: ranked ? (t) => t.chartRank : undefined }),
      page, info.totalNum, list.length)
    const chart = new Map(positions.map((t) => [String(t.songId), t]))
    result.chart = {}
    for (const song of result.songs) {
      const entry = chart.get(String(song.remote?.songId))
      const rank = qqNumber(entry?.rank)
      if (entry && rank)
        result.chart[song.id] = {
          rank,
          period: clean(info.period),
          change: resultCount(entry.rankType),
          value: resultCount(entry.rankValue)
        }
    }
    return result
  }
  if (kind === 'recommended')
    return tiles(
      'QQ',
      'playlist',
      (await req('playlist.HotRecommendServer', 'get_hot_recommend', { async: 1, cmd: 2 })).v_hot,
      (t) => [t.content_id, t.title, t.username || obj(t.creator).nick, qqPlaylistCover(t)]
    )
  if (kind === 'playlistId') {
    if (!/^[1-9]\d*$/.test(term) || !Number.isSafeInteger(Number(term))) throw Error('id')
    const r = await req('music.srfDissInfo.DissInfo', 'CgiGetDiss', {
      disstid: Number(term),
      onlysong: 1,
      song_begin: begin,
      song_num: 30
    })
    const info = verifyDiss(r, term)
    const entries = asRows(r.songlist)
    const count = resultCount(r.total_song_num) ?? resultCount(info.songnum)
    const advertised = resultCount(info.songnum)
    const hasMore = r.hasmore == null ? undefined : !!Number(r.hasmore)
    // QQ 会从两个总数中扣除本页过滤项，但下一偏移仍加 30，禁止拿其他歌曲填空。
    const filtered = rowsOf(r.filtered_song).length
    const completeTail = hasMore === false && count === advertised && count === begin + entries.length
    const filteredPage = filtered > 0 && hasMore === true && count != null && advertised === count &&
      entries.length > 0 && entries.length + filtered === 30 && count > begin + entries.length
    const slots = filteredPage ? entries.length + filtered : entries.length
    const total = filteredPage ? count + filtered : count
    if (
      Number(r.filter_song_num) > 0 ||
      (filtered && !completeTail && !filteredPage) ||
      rowsOf(r.invalid_song).length ||
      (advertised != null && count != null && advertised !== count) ||
      (total != null && begin < total && slots !== Math.min(30, total - begin)) ||
      (total != null && slots && begin + slots > total) ||
      (hasMore != null && total != null && hasMore !== (begin + slots < total)) ||
      (hasMore && slots !== 30)
    )
      throw Error('schema incomplete playlist')
    const result = tracks(entries, qqSong)
    if (result.songs.length !== entries.length) throw Error('schema incomplete playlist')
    await enrich(result.songs, signal)
    const out = playlistPage(result, page, total, slots)
    if (filtered && completeTail) return { ...out, total: begin + entries.length + filtered, more: false }
    return hasMore == null ? out : { ...out, more: hasMore }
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
    // 数字编号作为 singerMid 提交会成功返回空列表。首页取回正式 MID，后续分类统一使用它。
    const numeric = /^\d+$/.test(term)
    const singerId = numeric ? qqNumber(term) : undefined
    if (numeric && !singerId) throw Error('id')
    const r = await req('musichall.song_list_server', 'GetSingerSongList', {
      ...(numeric ? { singerId } : { singerMid: term }),
      begin,
      num: 30,
      order: 1
    })
    if (numeric && r.singerId != null && String(r.singerId) !== term) throw Error('schema id')
    if (!numeric && r.singerMid != null && r.singerMid !== term) throw Error('schema id')
    const entries = asRows(r.songList)
    const result = playlistPage(tracks(entries, qqSong), page, r.totalNum, entries.length)
    if (!numeric) return result
    // 旧响应可能只有歌曲。合唱曲只能采用编号匹配的署名，缺少证据时保留原编号和歌曲。
    const mid = r.singerMid ?? entries
      .flatMap(t => rowsOf(obj(t.songInfo || t).singer))
      .find(singer => String(singer.id) === term && singer.mid)?.mid
    if (mid == null || mid === '') return result
    if (typeof mid !== 'string' || !/^(?!\d+$)[\w-]{1,80}$/.test(mid)) throw Error('schema id')
    return { ...result, artistMid: mid }
  }
  if (kind === 'albumId') {
    const r = await req('music.musichallAlbum.AlbumSongList', 'GetAlbumSongList', {
      ...albumKey(term),
      begin,
      num: 30
    })
    const rows = asRows(r.songList)
    if (qqNumber(term)) {
      const id = r.albumID ?? r.albumId
      if (id != null && String(id) !== term) throw Error('schema id')
      for (const row of rows) {
        const album = obj(obj(row.songInfo || row).album)
        if (
          (id == null && album.id == null) ||
          (album.id != null && String(album.id) !== term) ||
          (album.mid && r.albumMid && album.mid !== r.albumMid)
        )
          throw Error('schema id')
      }
    } else if (r.albumMid && clean(r.albumMid) !== term) throw Error('schema id')
    return playlistPage(tracks(rows, qqSong), page, r.totalNum, rows.length)
  }
  const mv = (t: Row) => qqVideoRow(t)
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
  const types = {
    lyricSearch: 7,
    artist: 1,
    album: 2,
    playlist: 3,
    mv: 4,
    user: 8,
    qqShowSearch: 15,
    programSearch: 18
  }
  let res: unknown
  let meta: Row = {}
  try {
    const response = await qqSearch(term, types[kind as keyof typeof types], page, signal)
    meta = obj(field(response, 'req', 'data', 'meta'))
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
  const finish = (result: Results): Results => {
    const total = resultCount(meta.sum)
    if (total != null) result.total = total
    if (Number(meta.nextpage) === -1 || total === 0) result.more = false
    else if (Number(meta.nextpage) > page) result.more = true
    return result
  }
  if (kind === 'programSearch') return finish(tracks(field(res, 'song', 'list'), qqSong))
  if (kind === 'lyricSearch') {
    const songs = field(res, 'song', 'list')
    const result = lyricTracks(
      Array.isArray(songs) && songs.length ? songs : field(res, 'lyric', 'list') || songs,
      term,
      (t) => [
        t.lyric,
        t.lyric_hilight,
        // QQ 的完整纯文本以标题和艺人署名开头。
        typeof t.content === 'string'
          ? t.content.replace(/^[^\r\n]{1,240} - [^\r\n]{1,240}(?:\r?\n|$)/, '')
          : t.content
      ],
      qqSong
    )
    await enrich(result.songs, signal)
    return finish(result)
  }
  const key =
    kind === 'artist'
      ? 'singer'
      : kind === 'playlist'
        ? 'songlist'
        : kind === 'qqShowSearch'
          ? 'album'
          : kind
  const list = field(res, key, 'list')
  if (kind === 'artist')
    return finish(
      tiles('QQ', 'artist', list, (t) => [
        t.singerMID || t.singer_mid,
        t.singerName || t.singer_name,
        t.country,
        qqCover(t.singerMID || t.singer_mid, true),
        {
          trackCount: resultCount(t.songNum),
          albumCount: resultCount(t.albumNum),
          mvCount: resultCount(t.mvNum)
        }
      ])
    )
  if (key === 'album')
    return finish(
      tiles('QQ', 'album', list, (t) => [
        t.albumMID || t.album_mid,
        t.albumName || t.album_name,
        names(t.singer_list) || artistNames(t.singerName).join(' / '),
        t.albumPic || qqCover(t.albumMID || t.album_mid),
        { trackCount: resultCount(t.song_count) }
      ])
    )
  if (kind === 'playlist')
    return finish(
      tiles('QQ', 'playlist', list, (t) => [
        t.dissid || t.tid,
        t.dissname || t.title,
        obj(t.creator).name,
        t.imgurl || t.cover,
        { trackCount: resultCount(t.song_count) }
      ])
    )
  if (kind === 'user')
    return finish(
      tiles('QQ', 'user', list, (t) => [
        t.encrypt_uin,
        t.title,
        t.fans_title,
        t.pic,
        { userStats: { fans: resultCount(t.fans_num), works: resultCount(t.diss_num) } }
      ])
    )
  return finish(tracks(list, mv))
}

function albumKey(term: string) {
  if (!/^\d+$/.test(term)) return { albumMid: term }
  const albumId = qqNumber(term)
  if (!albumId) throw Error('id')
  return { albumId }
}

export async function albumFields(term: string, signal: AbortSignal): Promise<AlbumFields | undefined> {
  const data = await qqRequest(
    'music.musichallAlbum.AlbumInfoServer',
    'GetAlbumDetail',
    albumKey(term),
    signal
  )
  const t = obj(data.basicInfo)
  if (
    typeof t.albumMid !== 'string' ||
    !/^[\w-]{1,80}$/.test(t.albumMid) ||
    (qqNumber(term) ? String(t.albumID) !== term : t.albumMid !== term)
  )
    return
  const artist = rowsOf(obj(data.singer).singerList)
  return {
    id: term,
    name: t.albumName,
    by: artist,
    owner: artist.length === 1 ? artist[0].mid : undefined,
    published: t.publishDate,
    plays: entityPlays('QQ', 'album', t) ?? entityPlays('QQ', 'album', data),
    language: t.language,
    company: obj(data.company).name,
    tags: [t.albumType, t.genre],
    text: t.desc,
    image: 'https://y.gtimg.cn/music/photo_new/T002R500x500M000' + t.albumMid + '.jpg'
  }
}
