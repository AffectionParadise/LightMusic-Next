import JSON5 from 'json5'
import { miguCover, miguPortrait, miguResource } from './miguInfo'
import { optional, ncRead } from '../integrations/neteaseRead'
import { validArtistId } from '../../shared/artist'
import type { PlaylistInfo } from '../../shared/playlist'
import { picture } from '../../shared/picture'
import { get, qqRequest, resultCount } from './catalogue'
import { body, clean, obj, rowsOf } from '../media/remote'
import { collectionInfo, type CollectionFields } from './collectionInfo'
import { kgCatalogue } from './kgCatalogue'
import { qiDirectory, qiId } from './qiDirectory'
import { sodaCover } from './sodaCover'

interface ArtistFields extends CollectionFields {
  albums?: unknown
  videos?: unknown
  dramas?: unknown
  fans?: unknown
  partial?: boolean
}
function details(source: string, id: string, data: ArtistFields): PlaylistInfo {
  if (data.id == null || String(data.id) !== id) throw Error('schema id')
  const info = collectionInfo(source, id, data, 'artist')
  for (const key of ['albums', 'videos', 'dramas', 'fans'] as const) info[key] = resultCount(data[key])
  if (data.partial) info.partial = true
  return info
}
function labels(...values: unknown[]) {
  return values.flat().filter((x) => typeof x === 'string' && !/^\d+$/.test(x))
}
async function kugou(id: string, signal: AbortSignal) {
  if (!Number.isSafeInteger(Number(id))) throw Error('id')
  async function listeners(info: PlaylistInfo) {
    const more = await kgCatalogue(
      '/mobiles/api/v3/singer/info',
      AbortSignal.any([signal, AbortSignal.timeout(2200)]),
      {
        singerid: id,
        version: '1',
        srcappid: '2919',
        with_listener_index: '1',
        with_long_intro: '1',
        with_res_tag: '0'
      }
    ).catch(() => undefined)
    signal.throwIfAborted()
    if (more && String(more.singerid) === id) {
      info.monthListeners = resultCount(more.month_listener)
      info.yearListeners = resultCount(more.year_listener)
      const long = rowsOf(more.long_intro)
        .slice(0, 20)
        .map((row) => [clean(row.title), clean(row.content)].filter(Boolean).join('\n'))
        .join('\n')
      const text = collectionInfo(
        'KG',
        id,
        { name: info.item.name, text: long || more.mix_intro || more.intro },
        'artist'
      ).description
      if (text && text.length > (info.description?.length || 0)) info.description = text
    }

    return info
  }
  try {
    const t = await kgCatalogue('/kmr/v3/author', signal, {}, { author_id: Number(id) }, 'openapi.kugou.com')
    if (Number(t.is_publish) === 0) throw Error('restricted')
    const info = details('KG', id, {
      id: t.author_id,
      name: t.author_name,
      image: t.sizable_avatar || t.avatar,
      text: t.intro,
      tracks: t.audio_count ?? t.song_count,
      albums: t.album_count,
      videos: t.video_count ?? t.mv_count,
      fans: t.fans_count ?? t.fansnums
    })
    return listeners(info)
  } catch (e) {
    signal.throwIfAborted()
    // The public mobile directory also works when opening a pasted ID.
    // Only retry transient failures, never an access denial or mismatched ID.
    if (!(e instanceof Error) || !/^HTTP (404|500|502|503|504)$/.test(e.message)) throw e
    const r = await get('https://mobiles.kugou.com/api/v3/singer/info?singerid=' + id, signal)
    if (Number(r.status) !== 1) throw e
    const t = obj(r.data)
    const info = details('KG', id, {
      id: t.singerid,
      name: t.singername,
      image: t.imgurl,
      tracks: t.songcount,
      albums: t.albumcount,
      videos: t.mvcount,
      text: t.intro,
      tags: labels(t.alias, t.style, t.identity),
      partial: !clean(t.intro)
    })
    return Number(t.has_long_intro) === 1 ? listeners(info) : info
  }
}
export async function artistInfo(source: string, id: string, signal: AbortSignal): Promise<PlaylistInfo> {
  signal.throwIfAborted()
  if (!validArtistId(source, id)) throw Error('id')
  const read = (url: string) => get(url, signal)
  const make = (fields: ArtistFields) => details(source, id, fields)
  switch (source) {
    case 'NC': {
      const r = await read('https://music.163.com/api/artist/head/info/get?id=' + id)
      if (r.code !== 200) throw Error('schema ' + r.code)
      const t = obj(obj(r.data).artist)
      if (String(t.id) !== id) throw Error('schema id')
      const [bio, counts] = await Promise.all([
        optional(signal, task => ncRead('artist/introduction?id=' + id, task)),
        optional(signal, task => ncRead('artist/follow/count/get?id=' + id, task))
      ])
      const sections = rowsOf(bio?.introduction).slice(0, 24).map(row =>
        [row.ti, row.txt].filter(value => typeof value === 'string').filter(Boolean).join('\n'))
      return make({
        id: t.id,
        name: t.name,
        image: t.avatar || t.cover,
        text: [typeof t.briefDesc === 'string' ? t.briefDesc : '', ...sections].filter(Boolean).join('\n\n'),
        fans: obj(counts?.data).fansCnt,
        tracks: t.musicSize,
        albums: t.albumSize,
        videos: t.mvSize,
        tags: labels(t.alias, t.transNames, t.identities)
      })
    }
    case 'KG':
      return kugou(id, signal)
    case 'QQ': {
      const d = await qqRequest(
        'music.musichallSinger.SingerInfoInter',
        'GetSingerDetail',
        { singer_mids: [id], ex_singer: 1, wiki_singer: 1, group_singer: 0, pic: 1, photos: 0 },
        signal
      )
      const t = rowsOf(d.singer_list).find((x) => obj(x.basic_info).singer_mid === id)
      const base = obj(t?.basic_info),
        ext = obj(t?.ex_info)
      return make({
        id: base.singer_mid,
        name: base.name,
        image: 'https://y.gtimg.cn/music/photo_new/T001R500x500M000' + id + '.jpg',
        text: ext.desc,
        tags: labels(ext.foreign_name, ext.birthday, ext.area, ext.genre, ext.tag, ext.identity)
          .filter((tag) => !/^[\d,\s]+$/.test(String(tag)))
      })
    }
    case 'KW': {
      const t = obj(
        JSON5.parse(
          await body(
            'https://search.kuwo.cn/r.s?encoding=utf8&rformat=json&stype=artistinfo&artistid=' + id,
            signal
          )
        )
      )
      const path = clean(t.pic)
      return make({
        id: t.id,
        name: t.name,
        image:
          picture(path) ||
          (/^[\w/-]+\.jpg$/i.test(path) ? 'https://img4.kuwo.cn/star/starheads/' + path : undefined),
        text: t.info || t.desc,
        tracks: t.musicnum,
        albums: t.albumnum,
        videos: t.mvnum,
        tags: labels(t.country, t.language, t.oname)
      })
    }
    case 'MG': {
      const [header, bio] = await Promise.allSettled([
        read('https://app.c.nf.migu.cn/pc/bmw/singer/info/v1.1?singerId=' + id),
        miguResource('2002', id, AbortSignal.any([signal, AbortSignal.timeout(1800)]))
      ])
      signal.throwIfAborted()
      const summary = bio.status === 'fulfilled' ? bio.value : undefined
      if (header.status === 'rejected' && !summary) throw header.reason
      const r = header.status === 'fulfilled' ? header.value : {}
      if (r.code !== '000000' && !summary) throw Error('schema ' + r.code)
      const groups = rowsOf(obj(r.data).contents),
        t = rowsOf(groups[0]?.contents)[0] || {}
      const counts = rowsOf(groups[1]?.contents)
      const count = (action: string) => counts.find((x) => x.action === action)?.txt2
      const ref = URL.parse(clean(t.action))
      return make({
        id: t.singerId || ref?.searchParams.get('id') || summary?.singerId,
        name: t.txt || summary?.singer,
        text: summary?.summary,
        fans: summary?.followNums,
        image: miguCover(t.img3, t.img, summary?.imgs) || miguPortrait(id),
        tracks: count('song'),
        albums: count('album'),
        videos: count('mv')
      })
    }
    case 'QI': {
      const artistCode = await qiId('artist', id, signal)
      const t = obj((await qiDirectory('artist/info', { artistCode }, signal)).data)
      return details(source, artistCode, {
        id: t.artistCode,
        name: t.name,
        image: t.pic,
        text: t.introduce,
        tracks: t.trackTotal,
        albums: t.albumTotal,
        videos: t.videoTotal,
        tags: labels(t.region, t.birthPlace)
      })
    }
    case 'QS': {
      const r = await read('https://api.qishui.com/luna/pc/artists/' + id)
      if (Number(r.status_code || obj(r.status_info).status_code)) throw Error('restricted')
      const t = obj(r.artist_info),
        a = obj(t.artist_profile),
        stats = obj(t.stats)
      return make({
        id: t.id,
        name: t.name,
        image: sodaCover({ cover: t.url_avatar }),
        text: a.intro,
        tracks: stats.track_count,
        albums: stats.album_count,
        fans: stats.follower_count,
        tags: labels(a.career, a.born)
      })
    }
    case 'ME': {
      if (id.startsWith('org_')) {
        const r = await read('https://www.missevan.com/organization/profile?organization_id=' + id.slice(4))
        if (r.success === false) throw Error('restricted')
        const org = obj(obj(r.info).organization)
        return make({
          id: 'org_' + org.id,
          name: org.name,
          image: org.avatar || org.cover,
          text: [org.intro, org.announcement].filter(Boolean).join('\n'),
          tags: ['社团']
        })
      }
      const r = await read('https://www.missevan.com/dramaapi/cvinfo?cv_id=' + id + '&page=1&page_size=1')
      if (r.success === false) throw Error('restricted')
      const t = obj(obj(r.info).cv),
        icon = clean(t.icon)
      return make({
        id: t.id,
        name: t.name,
        image:
          picture(icon) ||
          (/^\/?(?:avatars|covers)\//.test(icon)
            ? new URL(icon, 'https://static.missevan.com/').href
            : undefined),
        text: t.profile,
        tags: labels(t.seiyalias, t.group, t.career),
        dramas: obj(obj(obj(r.info).dramas).pagination).count
      })
    }
    default:
      throw Error('source')
  }
}
