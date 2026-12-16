import { relatedKinds } from '../shared/related'
import { body, obj, field, remoteTrack } from './remote'
import { forumRelated } from './forumCatalogue'
import { qqSong,qqRequest,tiles, tracks, metadata, get, type Results } from './catalogue'
import { sound } from './stations'
import { decodeSongs } from './online'

export async function related(source: string, term: string, signal: AbortSignal): Promise<Results> {
  const match = /^([a-z]+)\.([\w-]{1,120})$/.exec(term)
  if (!match || !Object.hasOwn(relatedKinds, source) || !relatedKinds[source].includes(match[1]))
    throw Error('id')
  const [, kind, id] = match
  const req = (url: string) => get(url, signal)
  if (source==='HF'||source==='GG')return forumRelated(source,id,signal)
  if (source==='QQ'&&kind==='song'){
    if(!/^[a-zA-Z0-9]{5,32}$/.test(id))throw Error('id')
    const detail=await qqRequest('music.pf_song_detail_svr','get_song_detail_yqq',{song_mid:id},signal)
    const songid=Number(obj(detail.track_info).id)
    if(!Number.isSafeInteger(songid)||songid<=0)throw Error('schema')
    const [songs,lists]=await Promise.allSettled([
      qqRequest('rcmusic.similarSongRadioServer','get_simsongs',{songid},signal).then(r=>tracks(r.songInfoList,qqSong).songs.filter(t=>t.remote?.id!==id)),
      qqRequest('music.mb_gedan_recommend_svr','get_related_gedan',{sin:0,last_id:0,song_type:1,song_id:songid},signal).then(r=>tiles('QQ','playlist',r.vec_gedan,t=>[t.tid,t.dissname,t.creator,t.imgurl]).items)
    ])
    signal.throwIfAborted()
    if(songs.status==='rejected'&&lists.status==='rejected')throw songs.reason
    return {items:lists.status==='fulfilled'?lists.value:[],songs:songs.status==='fulfilled'?songs.value:[]}
  }
  if (source==='QQ'&&kind==='video'){
    const r=await qqRequest('video.VideoLogicServer','rec_video_byvid',{vid:id,required:['vid','name','cover_pic','duration','singers','uploader_nick','uploader_uin','video_switch','type'],support:1},signal)
    return tracks(r.list,t=>t.vid===id?[]:metadata(remoteTrack('QQ',t.vid,t.name||t.title,t.uploader_nick||t.singers,'MV',t.duration,true),t.cover_pic))
  }
  if (source === 'BI') {
    if (!/^BV\w+$/.test(id)) throw Error('id')
    const r = await req('https://api.bilibili.com/x/web-interface/archive/related?bvid=' + id)
    if (r.code !== 0) throw Error('schema ' + r.code)
    return tracks(r.data, (t) =>
      metadata(remoteTrack('BI', t.bvid, t.title, obj(t.owner).name, 'MV', t.duration, true), t.pic)
    )
  }
  if (source === 'QQ') {
    const r = await req(
      'https://c.y.qq.com/v8/fcg-bin/fcg_v8_simsinger.fcg?singer_mid=' + id + '&num=10&utf8=1&format=json'
    )
    return tiles('QQ', 'artist', field(r, 'singers', 'items'), (t) => [
      t.mid,
      t.name,
      '',
      'https://y.gtimg.cn/music/photo_new/T001R300x300M000' + t.mid + '.jpg'
    ])
  }
  if (!/^\d+$/.test(id)) throw Error('id')
  if (source === 'HK') {
    const r = await req('https://haokan.baidu.com/videoui/api/videorec?vid=' + id + '&act=pcRec&pd=pc')
    return tracks(field(r, 'data', 'response', 'videos'), (t) =>
      metadata(remoteTrack('HK', t.id, t.title, t.source_name, 'MV', t.duration, true), t.poster)
    )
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
  const nc = async (path: string) => {
    const r = await req('https://music.163.com/api/' + path)
    if (r.code !== 200) throw Error('restricted')
    return r
  }
  if (kind === 'video')
    return tracks((await nc('discovery/simiMV?mvid=' + id)).mvs, (t) =>
      metadata(
        remoteTrack('NC', t.id, t.name, t.artistName, 'MV', Number(t.duration) / 1000, true),
        t.cover
      )
    )
  if (kind === 'artist')
    return tiles('NC', 'artist', (await nc('discovery/simiArtist?artistid=' + id)).artists, (t) => [
      t.id,
      t.name,
      '',
      t.picUrl || t.img1v1Url
    ])
  const query = '?songid=' + id + '&offset=0&limit=50'
  const [songs, lists] = await Promise.allSettled([
    nc('v1/discovery/simiSong' + query).then((r) => decodeSongs('NC', { result: { songs: r.songs } })),
    nc('discovery/simiPlaylist' + query).then(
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
