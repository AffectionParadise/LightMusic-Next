import { miguPlaylistOwner } from './miguAuthor'
import { verifyDiss } from './qqTracks'
import { playlistInfo as kugouPlaylist } from './kgCollections'
import { entityPlays } from '../../shared/playCount'
import { qiDirectory } from './qiDirectory'
import { load } from 'cheerio'
import JSON5 from 'json5'
import { get, qqRequest, type Row } from './catalogue'
import { body, field, obj, rowsOf } from '../media/remote'
import { sodaCover } from './sodaCover'
import { collectionInfo, type CollectionFields } from './collectionInfo'
import { ncCounts } from './neteaseCounts'
import { validPlaylistId, type PlaylistInfo } from '../../shared/playlist'

export async function playlistInfo(source: string, id: string, signal: AbortSignal, dynamic = false): Promise<PlaylistInfo> {
  signal.throwIfAborted()
  if (!validPlaylistId(source, id)) throw Error('id')
  const make = (fields: CollectionFields) => collectionInfo(source, id, fields)
  const read = (url: string) => get(url, signal)
  switch (source) {
    case 'NC': {
      const r = await read('https://music.163.com/api/v6/playlist/detail?id=' + id + '&n=1&s=0')
      if (r.code !== 200) throw Error('schema ' + r.code)
      const t = obj(r.playlist),
        creator = obj(t.creator)
      const info = make({
        id: t.id,
        name: t.name,
        by: creator.nickname,
        owner: creator.userId || t.userId,
        tracks: t.trackCount,
        plays: entityPlays(source, 'playlist', t),
        image: t.coverImgUrl,
        tags: t.tags,
        text: t.description
      })
      return dynamic ? ncCounts(info, signal) : info
    }
    case 'KG': {
      const global = kugouPlaylist(id, signal)
      if (global) return global
      const numeric = /^\d+$/.test(id)
      const path = numeric
        ? 'v3/special/info?specialid=' + id
        : 'v5/special/info_v2?specialid=0&global_specialid=' + id + '&srcappid=2919'
      const r = await read('https://mobiles.kugou.com/api/' + path)
      if (Number(r.status) !== 1) throw Error('schema')
      const t = obj(r.data)
      return make({
        id: numeric ? t.specialid : t.global_specialid,
        name: t.specialname,
        by: t.nickname,
        tracks: t.songcount,
        plays: entityPlays(source, 'playlist', t),
        image: t.imgurl,
        tags: t.tags,
        text: t.intro
      })
    }
    case 'QQ': {
      const r = await qqRequest(
        'music.srfDissInfo.DissInfo',
        'CgiGetDiss',
        { disstid: Number(id), onlysong: 0, song_begin: 0, song_num: 1 },
        signal
      )
      const t = verifyDiss(r,id),
        owner = obj(t.creator)
      return make({
        id: t.id,
        name: t.title,
        by: owner.nick,
        owner: owner.encrypt_uin || owner.musicid,
        tracks: t.songnum,
        plays: entityPlays(source, 'playlist', t),
        image: t.picurl || t.picurl2,
        text: t.desc,
        tags: t.vec_tagname
      })
    }
    case 'KW': {
      const t: Row = obj(
        JSON5.parse(
          await body(
            'https://nplserver.kuwo.cn/pl.svc?op=getlistinfo&pid=' +
              id +
              '&pn=0&rn=1&encode=utf8&keyset=pl2012&identity=kuwo&pcmp4=1&vipver=MUSIC_9.0.5.0_W1&newver=1',
            signal
          )
        )
      )
      return make({
        id: t.id,
        name: t.title,
        by: t.uname,
        owner: t.uid,
        image: t.pic,
        tracks: t.total,
        plays: entityPlays(source, 'playlist', t),
        text: t.info,
        tags: t.tag
      })
    }
    case 'MG': {
      const r = await read(
        'https://app.c.nf.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do?needSimple=00&resourceType=2021&resourceId=' +
          id
      )
      const t = rowsOf(r.resource)[0]
      if (!t) throw Error('schema')
      const info = make({
        id: t.musicListId,
        name: t.title,
        by: t.ownerName,
        owner: t.ownerId,
        tracks: t.musicNum,
        plays: entityPlays(source, 'playlist', t),
        image: obj(t.imgItem).img,
        tags: t.tags,
        text: t.summary
      })
      miguPlaylistOwner(info, t)
      return info
    }
    case 'ME': {
      const t = obj(
        field(await read('https://www.missevan.com/sound/soundalllist?albumid=' + id), 'info', 'album')
      )
      if (Number(t.is_private)) throw Error('restricted')
      return make({
        id: t.id,
        name: t.title,
        by: t.username,
        owner: t.user_id,
        tracks: t.music_count,
        plays: entityPlays(source, 'playlist', t),
        image: t.front_cover || t.cover_image,
        text: t.intro
      })
    }
    case 'BI': {
      const t = obj(
        (await read('https://www.bilibili.com/audio/music-service-c/web/menu/info?sid=' + id)).data
      )
      return make({
        id: t.menuId,
        name: t.title,
        by: t.uname,
        owner: t.uid,
        tracks: Number(t.snum) > 0 ? t.snum : undefined,
        plays: entityPlays(source, 'playlist', t),
        image: t.cover,
        text: t.intro
      })
    }
    case 'FS': {
      const [uid, key] = id.split('_')
      const $ = load(await body('https://5sing.kugou.com/' + uid + '/dj/' + key + '.html', signal))
      const title = $('title')
        .text()
        .match(/^(.+?) - (.+?)的歌单 - 5sing音乐/i)
      const heading = $('h2.dj_title').first().clone()
      heading.children().remove()
      return make({
        name: title?.[1] || heading.text(),
        by: title?.[2],
        owner: uid,
        image: $('.lt.w_30 img').first().attr('src'),
        tracks: $('span.number').first().text().match(/\d+/)?.[0],
        text: $('#normalIntro').first().text(),
        tags: $('.c_wap.tag_box label')
          .map((_, el) => $(el).text())
          .get()
      })
    }
    case 'QS': {
      const r = await read('https://api.qishui.com/luna/pc/playlist/detail?playlist_id=' + id)
      const t = obj(r.playlist),
        owner = obj(t.owner)
      return make({
        id: t.id,
        name: t.title,
        by: owner.nickname,
        owner: owner.id,
        image: sodaCover(t),
        tracks: t.count_tracks,
        plays: entityPlays(source, 'playlist', t),
        text: t.description || t.desc,
        tags: t.tags
      })
    }
    case 'QI': {
      const r = await qiDirectory('tracklist/info', { id, pageNo: '1', pageSize: '1' }, signal)
      const t = obj(r.data)
      return make({
        id: t.id,
        name: t.title,
        tracks: t.trackCount,
        image: t.pic,
        tags: t.tagList || t.tags,
        text: t.desc
      })
    }
    default:
      throw Error('source')
  }
}
