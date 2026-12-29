import { readFetch } from '../integrations/accountReads'
import { ncRelatedClips, qqSongDetail } from '../media/songVideos'
import { ncRead, budget, canRetry } from '../integrations/neteaseRead'
import { ncWeapi } from '../integrations/neteaseApi'
import { kgCatalogue, kgClient } from './kgCatalogue'
import { relatedKinds } from '../../shared/related'
import { body, clean, json, obj, field, remoteTrack, responseBytes } from '../media/remote'
import { forumRelated } from './forumCatalogue'
import { qqSong, qqRequest, resultCount, tiles, tracks, metadata, get, type Results } from './catalogue'
import { sound } from './stations'
import { decodeSongs } from '../online'

export async function related(source: string, term: string, signal: AbortSignal): Promise<Results> {
  const match = /^([a-z]+)\.([\w-]{1,120})$/.exec(term)
  if (!match || !Object.hasOwn(relatedKinds, source) || !relatedKinds[source].includes(match[1]))
    throw Error('id')
  const [, kind, id] = match
  const req = (url: string) => get(url, signal)
  if (source === 'HF' || source === 'GG') return forumRelated(source, id, signal)
  if (source === 'QQ' && kind === 'song') {
    const { songid, track } = await qqSongDetail(id, signal)
    const relation = async (method: string) => {
      signal.throwIfAborted()
      const r = await qqRequest(
        'music.recommend.TrackRelationServer',
        method,
        method === 'GetSimilarSongs' ? { songid } : { songid, vecPlaylist: [] },
        signal
      )
      if (Number(r.retcode) !== 0) throw Error('schema')
      return r
    }
    const [songs, lists] = await Promise.allSettled([
      qqRequest('rcmusic.similarSongRadioServer', 'get_simsongs', { songid }, signal).then(async (r) => {
        if (Number(r.retcode)) throw Error('restricted')
        const entries =
          Array.isArray(r.songInfoList) && !r.songInfoList.length
            ? tracks((await relation('GetSimilarSongs')).vecSong, (row) => qqSong(obj(row.track)))
            : tracks(r.songInfoList, qqSong)
        const unique = new Map(
          entries.songs
            .filter(
              (t) =>
                t.remote?.id !== id && t.remote?.id !== track.mid && Number(t.remote?.songId) !== songid
            )
            .map((t) => [t.id, t])
        )
        return [...unique.values()]
      }),
      qqRequest(
        'music.mb_gedan_recommend_svr',
        'get_related_gedan',
        { sin: 0, last_id: 0, song_type: 1, song_id: songid },
        signal
      ).then(async (r) => {
        if (Number(r.retcode)) throw Error('restricted')
        if (Array.isArray(r.vec_gedan) && !r.vec_gedan.length) {
          const data = await relation('GetRelatedPlaylist')
          return tiles('QQ', 'playlist', data.vecPlaylist, (t) => [
            t.tid,
            t.title,
            t.creator,
            t.cover,
            { trackCount: resultCount(t.songNum) }
          ]).items
        }
        return tiles('QQ', 'playlist', r.vec_gedan, (t) => [t.tid, t.dissname, t.creator, t.imgurl]).items
      })
    ])
    signal.throwIfAborted()
    if (songs.status === 'rejected' && lists.status === 'rejected') throw songs.reason
    return {
      items: lists.status === 'fulfilled' ? lists.value : [],
      songs: songs.status === 'fulfilled' ? songs.value : []
    }
  }
  if (source === 'QQ' && kind === 'video') {
    const r = await qqRequest(
      'video.VideoLogicServer',
      'rec_video_byvid',
      {
        vid: id,
        required: [
          'vid',
          'name',
          'cover_pic',
          'duration',
          'singers',
          'uploader_nick',
          'uploader_uin',
          'video_switch',
          'type'
        ],
        support: 1
      },
      signal
    )
    return tracks(r.list, (t) =>
      t.vid === id
        ? []
        : metadata(
            remoteTrack(
              'QQ',
              t.vid,
              t.name || t.title,
              t.uploader_nick || t.singers,
              'MV',
              t.duration,
              true
            ),
            t.cover_pic
          )
    )
  }
  if (source === 'BI') {
    if (!/^BV\w+$/.test(id)) throw Error('id')
    const r = await req('https://api.bilibili.com/x/web-interface/archive/related?bvid=' + id)
    if (r.code !== 0) throw Error('schema ' + r.code)
    return tracks(r.data, (t) =>
      metadata(remoteTrack('BI', t.bvid, t.title, obj(t.owner).name, 'MV', t.duration, true), t.pic, {
        credits: [{ id: obj(t.owner).mid, name: obj(t.owner).name }]
      })
    )
  }
  if (source === 'QQ') {
    const r = await req(
      'https://c.y.qq.com/v8/fcg-bin/fcg_v8_simsinger.fcg?singer_mid=' + id + '&num=10&utf8=1&format=json'
    )
    const singers = obj(r.singers)
    // 没有相似歌手时，接口会显式返回空值及结束标记。
    const empty = singers.items === null && singers.hasmore === 0 && (r.code === undefined || r.code === 0)
    return tiles('QQ', 'artist', empty ? [] : singers.items, (t) => [
      t.mid,
      t.name,
      '',
      'https://y.gtimg.cn/music/photo_new/T001R300x300M000' + t.mid + '.jpg'
    ])
  }
  if (source === 'NC' && kind === 'video' && !/^\d+$/.test(id)) return ncRelatedClips(id, signal)
  if (!/^\d+$/.test(id)) throw Error('id')
  if (source === 'KG' && kind === 'artist') {
    const { appid, clientver, clienttime, mid, key } = kgClient()
    const data = await kgCatalogue(
      '/v1/author/similar',
      signal,
      {},
      {
        appid: String(appid),
        clientver: String(clientver),
        clienttime: String(clienttime),
        mid,
        key,
        data: [{ author_id: id }]
      },
      'kmr.service.kugou.com'
    )
    const rows = Array.isArray(data.list) ? data.list[0] : undefined
    if (!Array.isArray(rows)) throw Error('schema')
    return tiles(
      'KG',
      'artist',
      rows.filter((t) => String(obj(t).author_id) !== id),
      (t) => [t.author_id, t.author_name, t.intro, t.sizable_avatar || t.avatar]
    )
  }
  if (source === 'HK') {
    // HkMvMenuReq 发送视频标题与规范来源页。导航键不含标题，按来源重新查找匹配标题。
    const page = 'https://haokan.baidu.com/v?vid=' + id
    const info = await req(page + '&_format=json')
    const meta = obj(field(info, 'data', 'apiData', 'curVideoMeta'))
    if (Number(info.errno) || !meta.title) throw Error('restricted')
    if (String(meta.id) !== id) throw Error('schema id')
    const query = new URLSearchParams({ title: clean(meta.title), vid: id, act: 'pcRec', pd: 'pc' })
    const response = await readFetch('https://haokan.baidu.com/videoui/api/videorec?' + query, {
      signal,
      redirect: 'error',
      headers: { Referer: page }
    })
    const text = (await responseBytes(response)).toString('utf8')
    if (/^\s*</.test(text)) throw Error('restricted')
    const data = obj(json(text))
    if (Number(data.errno)) throw Error('restricted')
    const seen = new Set([id])
    return tracks(field(data, 'data', 'response', 'videos'), (t) => {
      const key = String(t.id || '')
      if (!/^[1-9]\d{0,23}$/.test(key) || seen.has(key) || !clean(t.title)) return []
      seen.add(key)
      return metadata(remoteTrack('HK', key, t.title, t.source_name, 'MV', t.duration, true), t.poster, {
        credits: [{ id: t.mthid, name: t.source_name }],
        isPay: t.is_pay_column,
        isPreview: t.is_preview
      })
    })
  }
  if (source === 'ME') {
    const path =
      kind === 'song'
        ? 'sound/getsoundlike?sound_id=' + id + '&type=15'
        : 'dramaapi/getdrama?drama_id=' + id
    const info = obj((await req('https://www.missevan.com/' + path)).info)
    if (!Array.isArray(info.dramas) && !Array.isArray(info.sounds) && !Array.isArray(info.recommend))
      throw Error('schema')
    const result = tiles('ME', 'radio', info.dramas || info.recommend || [], (t) => [
      t.id,
      t.name,
      '',
      t.front_cover
    ])
    return { ...result, songs: tracks(info.sounds || [], sound).songs }
  }
  if (source === 'NC' && kind === 'playlist') {
    if (!/^[1-9]\d{0,22}$/.test(id)) throw Error('id')
    try {
      const data = await ncRead('playlist/detail/rcmd/get?scene=playlist_head&playlistId=' + id + '&newStyle=true', budget(signal))
      const list = obj(data.data).recPlaylist
      if (!Array.isArray(list)) throw Error('schema')
      const seen = new Set([id])
      const distinct = list.map(entry => obj(obj(entry).playlist)).filter(row => {
        const key = String(row.id)
        if (!/^[1-9]\d{0,22}$/.test(key) || seen.has(key) || !row.name) return false
        seen.add(key)
        return true
      })
      if (list.length && !distinct.length) throw Error('schema')
      return tiles('NC', 'playlist', distinct, t => [t.id, t.name, obj(t.creator).nickname, t.coverImgUrl])
    } catch (error) {
      if (!canRetry(error, signal)) throw error
    }
  }
  if (source === 'DB' || kind === 'playlist') {
    const { load } = await import('cheerio')
    const nc = source === 'NC'
    const $ = load(
      await body(
        nc
          ? 'https://music.163.com/playlist?id=' + id
          : 'https://' + (kind === 'album' ? 'music' : 'movie') + '.douban.com/subject/' + id + '/',
        signal
      )
    )
    const data = $(nc ? '.m-rctlist li' : 'dl.subject-rec-list,#recommendations dl')
      .toArray()
      .map((node) => {
        const a = $(node)
          .find(nc ? '.f-thide a' : 'dd a')
          .first()
        return {
          key: a.attr('href')?.match(nc ? /playlist\?id=(\d+)/ : /subject\/(\d+)\//)?.[1],
          name: a.text(),
          image: $(node).find('img').attr('src')
        }
      })
    return tiles(source, nc ? 'playlist' : kind === 'radio' ? 'radio' : 'album', data, (t) => [
      t.key,
      t.name,
      '',
      t.image
    ])
  }
  if (kind === 'video')
    return tracks((await ncWeapi('discovery/simiMV', { mvid: id }, signal)).mvs, (t) =>
      metadata(
        remoteTrack('NC', t.id, t.name, t.artistName, 'MV', Number(t.duration) / 1000, true),
        t.cover
      )
    )
  if (kind === 'artist')
    return tiles(
      'NC',
      'artist',
      (await ncWeapi('discovery/simiArtist', { artistid: id }, signal)).artists,
      (t) => [t.id, t.name, '', t.picUrl || t.img1v1Url]
    )
  const query = { songid: id, offset: '0', limit: '50' }
  const [songs, lists] = await Promise.allSettled([
    ncWeapi('v1/discovery/simiSong', query, signal).then((r) =>
      decodeSongs('NC', { result: { songs: r.songs } })
    ),
    ncWeapi('discovery/simiPlaylist', query, signal).then(
      (r) =>
        tiles('NC', 'playlist', r.playlists, (t) => [t.id, t.name, obj(t.creator).nickname, t.coverImgUrl])
          .items
    )
  ])
  signal.throwIfAborted()
  const result = {
    items: lists.status === 'fulfilled' ? lists.value : [],
    songs: songs.status === 'fulfilled' ? songs.value : []
  }
  if (!result.items.length && !result.songs.length) {
    if (songs.status === 'rejected') throw songs.reason
    if (lists.status === 'rejected') throw lists.reason
  }
  return result
}
