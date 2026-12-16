import { albumPictures, filmPictures } from './gallery'
import { body, credits, json } from './remote'
import { recommendationTags, recommendationParam } from '../shared/recommendations'
import { extendedProfile } from './extendedProfile'
import { profile } from './profiles'
import { subPages, type SubPage } from '../shared/profiles'
import { related } from './related'
import { playlistTags } from './playlistTags'
import { comments } from './comments'
import { z } from 'zod'
import { remoteTrack, field, rowsOf, obj, clean, querySource } from './providers'
import { decodeSongs } from './online'
import type { Entity } from '../shared/model'
const id = z.union([z.string().regex(/^\d+$/), z.number()]).transform(String)
const rows = z.array(z.record(z.string(), z.unknown()))
const dict = z.record(z.string(), z.unknown())
const artFields = ['coverImgUrl', 'picUrl', 'img1v1Url', 'avatarUrl', 'cover', 'imgurl']
import {
  browseKinds as kinds,
  type BrowseKind as Kind,
  sourcesFor,
  cataloguePageSize,
  supports,
  pageable
} from '../shared/catalogue'
import {
  qqRequest,
  kugou,
  kuwo,
  tencent,
  picture,
  get,
  metadata,
  type Results as Result
} from './catalogue'
import { migu, missevan, bilibili, lizhi, ximalaya } from './stations'
import { otherCatalogue } from './otherCatalogue'
export { kinds }
export type { Kind }
export function artwork(value: unknown, video = false) {
  const url = picture(value)
  if (!url) return
  if (/\.music\.126\.net\//.test(url)) return url + (video ? '?param=640y360' : '?param=320y320')
  return url
}
type NetEaseKind = Exclude<
  Kind,
  SubPage | 'partsId' | 'allPlaylists' | 'hotSongs' | 'lzId' | 'rankId' | 'comments' | 'related'
>
async function hints(source: string, kind: Kind, term: string, signal: AbortSignal): Promise<Result> {
  const q = encodeURIComponent(term)
  let notes: string[]
  if (source === 'QQ' && kind === 'trends') {
    const r = await qqRequest(
      'tencent_musicsoso_hotkey.HotkeyService',
      'GetHotkeyForQQMusicPC',
      { search_id: '', uin: 0 },
      signal
    )
    notes = rowsOf(r.vec_hotkey).map((t) => clean(t.title))
  } else if (source === 'KW' && kind === 'trends') {
    const r = await get(
      'https://hotword.kuwo.cn/hotword.s?prod=kwplayer_ar_9.3.0.1&corp=kuwo&newver=2&vipver=9.3.0.1&source=kwplayer_ar_9.3.0.1_40.apk&p2p=1&notrace=0&uid=0&plat=kwplayer_ar&rformat=json&encoding=utf8&tabid=1',
      signal
    )
    notes = rowsOf(r.tagvalue).map((t) => clean(t.key))
  } else if (source === 'MG') {
    const r = await get(
      'https://app.u.nf.migu.cn/pc/resource/content/tone_search_suggest/v1.0?text=' + q,
      signal
    )
    notes = rowsOf(field(r, 'data', 'songList')).map((t) => clean(t.songName))
  } else if (source === 'QS') {
    const r = await get('https://api.qishui.com/luna/pc/sug?q=' + q, signal)
    notes = rowsOf(r.sugs).map((t) => clean(t.suggestion))
  } else if (source === 'KG') {
    if (kind === 'trends') {
      const r = await get('https://mobiles.kugou.com/api/v3/search/hot?plat=0&count=20', signal)
      notes = rowsOf(field(r, 'data', 'info')).map((t) => clean(t.keyword || t.keyword_name))
    } else {
      const r = await get(
        'https://searchtip.kugou.com/getSearchTip?keyword=' + q + '&MusicTipCount=6',
        signal
      )
      notes = rowsOf(r.data)
        .flatMap((t) => rowsOf(t.RecordDatas))
        .map((t) => clean(t.HintInfo))
    }
  } else if (source === 'QQ') {
    const r = await get(
      'https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key=' + q + '&format=json',
      signal
    )
    notes = ['song', 'singer', 'album', 'mv'].flatMap((k) =>
      rowsOf(field(r, 'data', k, 'itemlist')).map((t) => clean(t.name))
    )
  } else {
    const { querySource } = await import('./providers')
    notes = (await querySource('KW', term, 1, signal)).map((t) => t.title)
  }
  return { items: [], songs: [], notes: [...new Set(notes.filter(Boolean))].slice(0, 12) }
}
export async function discover(
  kind: Kind,
  term: string,
  page: number,
  signal: AbortSignal,
  source = 'NC'
): Promise<Result> {
  if (kind === 'lzId') source = 'LZ'
  if (kind.endsWith('Id') && !/^[a-zA-Z0-9_-]{1,120}$/.test(term)) throw Error('id')
  if (!supports(source, kind)) throw Error('source')
  if (source === 'DT' && kind === 'albumId') return albumPictures(term, page, signal)
  if (source === 'DB' && (kind === 'radioId' || kind === 'radioPostersId'))
    return filmPictures(term, page, kind === 'radioPostersId', signal)
  const extra = extendedProfile(source, kind, term, page, signal)
  if (extra) return extra
  if (subPages.some((k) => kind === k) || (kind === 'userId' && ['DB', 'DT', 'QQ'].includes(source)))
    return profile(source, kind, term, page, signal)
  if (kind === 'related') return related(source, term, signal)
  if (kind === 'comments') return comments(source, term, page, signal)
  if (source === 'ALL') {
    if (kind.endsWith('Id')) throw Error('source')
    const filtered = recommendationTags(source, kind).includes(term)
    const keys = sourcesFor(kind).filter(
        (k) =>
          (page === 1 || pageable(k, kind)) && (!filtered || recommendationTags(k, kind).includes(term))
      ),
      batches: Result[] = [],
      failed: string[] = []
    let next = 0
    async function worker() {
      while (next < keys.length) {
        const index = next++,
          key = keys[index]
        signal.throwIfAborted()
        try {
          batches[index] = await discover(
            kind,
            term,
            page,
            AbortSignal.any([signal, AbortSignal.timeout(4500)]),
            key
          )
        } catch {
          failed.push(key)
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(keys.length, 6) }, worker))
    signal.throwIfAborted()
    // Round robin keeps small catalogues visible without discarding the longer lists.
    const mixed = <T>(rows: T[][]) => {
      const result: T[] = []
      for (let n = 0; n < Math.max(0, ...rows.map((group) => group.length)); n++)
        for (const group of rows) if (n < group.length) result.push(group[n])
      return result
    }
    const ok = batches.filter(Boolean)
    return {
      items: mixed(ok.map((x) => x.items)),
      songs: mixed(ok.map((x) => x.songs)),
      notes: [
        ...new Set(
          kind === 'suggest' || kind === 'trends'
            ? mixed(ok.map((x) => x.notes || []))
            : ok.flatMap((x) => x.notes || [])
        )
      ],
      failed,
      more: keys.some(
        (key, i) =>
          pageable(key, kind) &&
          !!batches[i] &&
          batches[i].more !== false &&
          (batches[i].items.length > 0 || batches[i].songs.length > 0 || batches[i].more === true)
      )
    }
  }
  const hotChart: Record<string, string> = { NC: '3778678', KG: '8888', KW: '16', QQ: '26' }
  if (kind === 'hotSongs' && hotChart[source])
    return discover('rankId', hotChart[source], page, signal, source)
  if (source === 'NC')
    return netEase(kind === 'rankId' ? 'playlistId' : (kind as NetEaseKind), term, page, signal)
  if (kind === 'programSearch') {
    const songs = await querySource(source, term, page, signal)
    return { items: [], songs, more: songs.length >= 30 }
  }
  if (kind === 'tags' || kind === 'byTag') return playlistTags(source, kind, term, page, signal)
  if (kind === 'suggest' || kind === 'trends') return hints(source, kind, term, signal)
  const adapters = {
    KG: kugou,
    KW: kuwo,
    QQ: tencent,
    MG: migu,
    ME: missevan,
    BI: bilibili,
    XM: ximalaya,
    LZ: lizhi
  }
  const fn = adapters[source as keyof typeof adapters] || otherCatalogue
  return fn({ source, kind, term, page, signal })
}
function tile(raw: Record<string, unknown>, kind: Entity['kind']): Entity {
  const creator = dict.safeParse(raw.creator || raw.artist || raw.dj).data
  return {
    source: 'NC',
    kind,
    id: id.parse(raw.id ?? raw.userId),
    name: String(raw.name || raw.nickname || ''),
    by: String(creator?.name || creator?.nickname || raw.updateFrequency || ''),
    image: artFields.map((k) => artwork(raw[k])).find(Boolean)
  }
}
function resource(result: unknown, kind: Entity['kind']): Result {
  return {
    items: rows
      .parse(result)
      .slice(0, 90)
      .flatMap((r) => {
        try {
          return [tile(r, kind)]
        } catch {
          return []
        }
      }),
    songs: []
  }
}
function songs(result: unknown) {
  const list = rows.parse(result)
  return { items: [], songs: decodeSongs('NC', { result: { songs: list } }) }
}
async function netEase(
  kind: NetEaseKind,
  term: string,
  page: number,
  signal: AbortSignal
): Promise<Result> {
  const base = 'https://music.163.com/api/'
  async function get(route: string) {
    const data = dict.parse(json(await body(base + route, signal)))
    if (data.code !== 200) throw Error('服务暂时不可用')
    return data
  }
  const offset = (page - 1) * 30
  const slice = 'limit=30&offset=' + offset
  const termQ = encodeURIComponent(term)
  const notes = (rows: unknown, fn: (r: Record<string, unknown>) => string) => ({
    songs: [],
    items: [],
    notes: rowsOf(rows).map(fn).filter(Boolean).slice(0, 500)
  })
  const videos = (rows: unknown) => ({
    items: [],
    songs: rowsOf(rows).flatMap((t) =>
      metadata(
        remoteTrack(
          'NC',
          t.id,
          t.name,
          t.artistName || obj(rowsOf(t.artists)[0]).name,
          'MV',
          Number(t.duration) / 1000,
          true
        ),
        t.cover || t.imgurl || t.picUrl,
        { credits: credits(t.artists) }
      )
    )
  })
  if (kind === 'lyricSearch')
    return songs(field(await get('search/get?type=1006&' + slice + '&s=' + termQ), 'result', 'songs') || [])
  if (kind === 'mvTop') {
    const area = recommendationParam('NC', kind, term)
    if (area) {
      const data = await get('mv/toplist?area=' + encodeURIComponent(area) + '&' + slice)
      const result = videos(data.data)
      return { ...result, more: typeof data.more === 'boolean' ? data.more : result.songs.length === 30 }
    }
    return videos((await get('mv/first?' + slice)).data)
  }
  if (kind === 'mv')
    return videos(field(await get('search/get?type=1004&' + slice + '&s=' + termQ), 'result', 'mvs'))
  if (kind === 'radio')
    return resource(
      field(await get('search/get?type=1009&' + slice + '&s=' + termQ), 'result', 'djRadios') || [],
      'radio'
    )
  if (kind === 'hotRadio' || kind === 'newRadio')
    return resource(
      (await get('djradio/toplist?type=' + (kind === 'hotRadio' ? 1 : 0) + '&' + slice)).toplist,
      'radio'
    )
  if (kind === 'programSearch' || kind === 'program' || kind === 'radioId') {
    let programs, more, total
    if (kind === 'programSearch') {
      // Voice search caps a page at 20, unlike song and radio catalogues.
      const limit = cataloguePageSize('NC', kind)
      const data = dict.parse(
        (
          await get(
            'search/voice/get?keyword=' +
              termQ +
              '&scene=normal&limit=' +
              limit +
              '&offset=' +
              (page - 1) * limit
          )
        ).data
      )
      programs = rows.parse(data.resources ?? []).map((item) => obj(item.baseInfo))
      total = Number(data.totalCount) || undefined
      more = total ? page * limit < total : programs.length === limit
    } else {
      if (kind === 'radioId') id.parse(term)
      const data = await get(
        kind === 'program'
          ? 'program/recommend/v1?' + slice
          : 'v1/dj/program/byradio?radioId=' + term + '&asc=false&' + slice
      )
      programs = rowsOf(data.programs)
    }
    return {
      items: [],
      more,
      total,
      songs: programs.flatMap((t) => {
        const track = obj(t.mainSong)
        return metadata(
          remoteTrack(
            'NC',
            track.id,
            t.name || track.name,
            obj(t.dj).nickname,
            obj(t.radio).name,
            Number(track.duration || t.duration) / 1000
          ),
          t.coverUrl || obj(t.radio).picUrl,
          {
            programId: t.id,
            releaseId: obj(t.radio).id,
            credits: [{ id: obj(t.dj).userId, name: clean(obj(t.dj).nickname) }]
          }
        )
      })
    }
  }
  if (kind === 'recommended')
    return resource((await get('personalized/playlist?limit=30')).result, 'playlist')
  if (kind === 'rising') return netEase('playlistId', '19723756', page, signal)
  if (kind === 'tags') return notes((await get('playlist/catalogue')).sub, (r) => String(r.name || ''))
  if (kind === 'byTag') {
    const categories = rowsOf((await get('playlist/catalogue')).sub)
    if (!categories.some((t) => t.name === term)) return { items: [], songs: [] }
    return resource((await get('playlist/list?order=hot&cat=' + termQ + '&' + slice)).playlists, 'playlist')
  }
  if (kind === 'trends')
    return notes(
      field(await get('search/chart/detail?id=HOT_SEARCH_SONG%23%40%23'), 'data', 'itemList'),
      (r) => String(r.searchWord || '')
    )
  if (kind === 'suggest') {
    const r = obj((await get('search/suggest/web?s=' + termQ)).result)
    return notes([r.songs, r.artists, r.albums, r.playlists].flat(), (n) => String(n.name || ''))
  }
  if (kind === 'rank') return resource((await get('toplist')).list, 'rank')
  if (kind === 'hot')
    return resource((await get('playlist/highquality/list?limit=30')).playlists, 'playlist')
  const param = recommendationParam('NC', kind, term)
  if (kind === 'newAlbum') {
    const r = await get('album/new?area=' + param + '&' + slice)
    const result = resource(r.albums, 'album')
    return {
      ...result,
      more: typeof r.total === 'number' ? r.total > offset + 30 : result.items.length === 30
    }
  }
  if (kind === 'singers') {
    const [type, area, initial] = param.split(' ')
    const r = await get(
      'v1/artist/list?' + slice + '&type=' + type + '&area=' + area + '&initial=' + initial
    )
    const result = resource(r.artists, 'artist')
    return { ...result, more: typeof r.more === 'boolean' ? r.more : result.items.length === 30 }
  }
  if (kind === 'new') {
    const list = rows.parse((await get('discovery/new/songs?areaId=' + param)).data)
    return {
      ...songs(list.slice(offset, offset + 30)),
      total: list.length,
      more: offset + 30 < list.length
    }
  }
  if (['playlistId', 'albumId', 'artistId', 'userId'].includes(kind)) id.parse(term)
  if (kind === 'playlistId') {
    const playlist = dict.parse((await get('v6/playlist/detail?id=' + term + '&n=1000&s=0')).playlist)
    const initial = rowsOf(playlist.tracks)
    const order =
      Array.isArray(playlist.trackIds) && playlist.trackIds.length ? rowsOf(playlist.trackIds) : initial
    if (!Array.isArray(playlist.trackIds) && !Array.isArray(playlist.tracks)) throw Error('schema')
    const ids = order
      .slice(offset, offset + 30)
      .map((t) => String(t.id))
      .filter((k) => /^[1-9]\d{0,22}$/.test(k))
    const known = new Map(initial.filter((t) => t.name).map((t) => [String(t.id), t]))
    const missing = [...new Set(ids.filter((k) => !known.has(k)))]
    if (missing.length) {
      const c = encodeURIComponent(JSON.stringify(missing.map((id) => ({ id }))))
      const detail = await get('v3/song/detail?c=' + c)
      for (const t of rows.parse(detail.songs)) {
        const k = String(t.id)
        if (t.name && missing.includes(k)) known.set(k, t)
      }
    }
    // IDs are the authoritative order, including duplicate or withdrawn tracks.
    const found = songs(ids.flatMap((k) => (known.has(k) ? [known.get(k)!] : [])))
    return { ...found, more: offset + 30 < order.length, total: order.length }
  }
  if (kind === 'userId')
    return resource(
      (await get('user/playlist?uid=' + term + '&limit=30&offset=' + offset)).playlist,
      'playlist'
    )
  if (kind === 'albumId') return songs((await get('v1/album/' + term)).songs)
  if (kind === 'artistId')
    return songs(
      (await get('v1/artist/songs?id=' + term + '&limit=30&offset=' + offset + '&order=hot')).songs
    )
  const [type, key] = {
    playlist: [1000, 'playlists'],
    album: [10, 'albums'],
    artist: [100, 'artists'],
    user: [1002, 'userprofiles']
  }[kind]
  const data = dict.parse(
    (await get('search/get?type=' + type + '&limit=30&offset=' + offset + '&s=' + encodeURIComponent(term)))
      .result
  )
  return resource(data[key] || [], kind)
}
