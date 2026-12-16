import { sections } from '../core/behavior'
import { validRadioId } from '../shared/radio'
import { validUserId } from '../shared/user'
import { ncWeapi } from './neteaseApi'
import { kgCatalogue } from './kgCatalogue'
import { ncSearch, programCategories } from './searchApi'
import { withAlbum, type AlbumFields } from './collectionInfo'
import { albumPictures, filmPictures } from './gallery'
import { body, credits, json, responseBytes } from './remote'
import { taggedPage } from './taggedPage'
import { loadTagTable } from './recommendationTags'
import { combineTagged } from './tagResults'
import { isMusicHall, isRecommendation, recommendationParam, presetTags } from '../shared/recommendations'
import { extendedProfile } from './extendedProfile'
import { profile } from './profiles'
import { subPages, type SubPage } from '../shared/profiles'
import { related } from './related'
import { songVideos } from './songVideos'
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
  resultCount,
  playlistPage,
  kugou,
  kuwo,
  tencent,
  picture,
  get,
  metadata,
  type Results as Result
} from './catalogue'
import { migu, missevan, bilibili, lizhi, ximalaya } from './stations'
import { lyricHit } from './lyricSearch'
import { qiDirectory } from './qiDirectory'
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
  | SubPage
  | 'songVideosId'
  | 'partsId'
  | 'allPlaylists'
  | 'hotSongs'
  | 'lzId'
  | 'rankId'
  | 'comments'
  | 'related'
>
async function joinedHints(jobs: Promise<string[]>[]) {
  const replies = await Promise.allSettled(jobs)
  const ok = replies.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  if (!ok.length) throw (replies[0] as PromiseRejectedResult).reason
  const result = new Set<string>()
  for (let i = 0; i < Math.max(0, ...ok.map((t) => t.length)); i++)
    for (const words of ok) if (words[i]) result.add(words[i])
  return [...result]
}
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
    const hot = async () => {
      const r = await get(
        'https://hotword.kuwo.cn/hotword.s?prod=kwplayer_ar_9.3.0.1&corp=kuwo&newver=2&vipver=9.3.0.1&source=kwplayer_ar_9.3.0.1_40.apk&p2p=1&notrace=0&uid=0&plat=kwplayer_ar&rformat=json&encoding=utf8&tabid=1',
        signal
      )
      return rowsOf(r.tagvalue).map((t) => clean(t.key))
    }
    const web = async () => {
      const r = await get('https://wapi.kuwo.cn/api/www/search/searchKey?key=&httpsStatus=1', signal)
      return Array.isArray(r.data) ? r.data.map(clean) : []
    }
    notes = await joinedHints([hot(), web()])
  } else if (source === 'KW') {
    const r = await get(
      'https://wapi.kuwo.cn/openapi/v1/www/search/searchKey?key=' + q + '&httpsStatus=1',
      signal
    )
    notes = Array.isArray(r.data)
      ? r.data.map((t) => clean(String(t).match(/RELWORD=([^\r\n]+)/)?.[1]))
      : []
  } else if (source === 'MG' && kind === 'trends') {
    const data = obj((await get('https://jadeite.migu.cn/music_search/v3/search/hotword', signal)).data)
    notes = [...rowsOf(rowsOf(data.hotwords)[0]?.hotwordList), ...rowsOf(data.discovery)].map((t) =>
      clean(t.word)
    )
  } else if (source === 'MG') {
    const r = await get(
      'https://app.u.nf.migu.cn/pc/resource/content/tone_search_suggest/v1.0?text=' + q,
      signal
    )
    notes = rowsOf(field(r, 'data', 'songList')).map((t) => clean(t.songName))
  } else if (source === 'QI') {
    const r = await qiDirectory('search/sug', { type: '', word: term }, signal)
    if (!Array.isArray(r.data)) throw Error('schema')
    notes = r.data.filter((t) => typeof t === 'string').map(clean)
  } else if (source === 'QS') {
    const r = await get('https://api.qishui.com/luna/pc/sug?q=' + q, signal)
    notes = rowsOf(r.sugs).map((t) => clean(t.suggestion))
  } else if (source === 'KG') {
    if (kind === 'trends') {
      const hot = async () => {
        const d = await kgCatalogue(
          '/api/v3/search/hot_tab',
          signal,
          { plat: '0' },
          undefined,
          'msearch.kugou.com'
        )
        return rowsOf(rowsOf(d.list)[0]?.keywords).map((t) => clean(t.keyword))
      }
      const defaults = async () => {
        const d = await kgCatalogue(
          '/searchnofocus/v1/search_no_focus_word',
          signal,
          {},
          {
            plat: 0,
            userid: 0,
            tags: '{}',
            vip_type: 65530,
            m_type: 0,
            own_ads: {},
            ability: '3',
            sources: [],
            bitmap: 2,
            mode: 'normal'
          }
        )
        return rowsOf(d.ads).map((t) => clean(t.title))
      }
      notes = await joinedHints([hot(), defaults()]).catch(() => [])
      if (!notes.length) {
        const r = await get('https://mobiles.kugou.com/api/v3/search/hot?plat=0&count=20', signal)
        notes = rowsOf(field(r, 'data', 'info')).map((t) => clean(t.keyword || t.keyword_name))
      }
    } else {
      const legacy = async () => {
        const r = await get(
          'https://msearchcdn.kugou.com/new/app/i/search.php?cmd=302&keyword=' + q,
          signal
        )
        return rowsOf(r.data).map((t) => clean(t.keyword))
      }
      const tip = async () => {
        const r = await kgCatalogue(
          '/v2/getSearchTip',
          signal,
          {
            keyword: term,
            AlbumTipCount: '10',
            CorrectTipCount: '10',
            MVTipCount: '10',
            MusicTipCount: '10',
            radiotip: '1'
          },
          undefined,
          'searchtip.kugou.com'
        )
        return rowsOf(r.list)
          .flatMap((t) => rowsOf(t.RecordDatas))
          .map((t) => clean(t.HintInfo))
      }
      notes = await joinedHints([legacy(), tip()]).catch(() => [])
      if (!notes.length) {
        const r = await get(
          'https://searchtip.kugou.com/getSearchTip?keyword=' +
            q +
            '&MusicTipCount=10&AlbumTipCount=10&MVTipCount=10&CorrectTipCount=10&radiotip=1',
          signal
        )
        notes = rowsOf(r.data)
          .flatMap((t) => rowsOf(t.RecordDatas))
          .map((t) => clean(t.HintInfo))
      }
    }
  } else if (source === 'QQ') {
    const r = await get(
      'https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key=' +
        q +
        '&format=json&is_xml=0&loginUin=0&hostUin=0&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq&needNewCode=0',
      signal
    )
    notes = ['song', 'singer', 'album', 'mv'].flatMap((k) =>
      rowsOf(field(r, 'data', k, 'itemlist')).map((t) => clean(t.name))
    )
  } else {
    throw Error('source')
  }
  return { items: [], songs: [], notes: [...new Set(notes.filter(Boolean))].slice(0, 12) }
}
export async function discover(
  kind: Kind,
  term: string,
  page: number,
  signal: AbortSignal,
  source = 'NC',
  forceTags = false,
  category = ''
): Promise<Result> {
  signal.throwIfAborted()
  if ((kind === 'radioId' || kind === 'radioDescId') && !validRadioId(source, term)) throw Error('id')
  // MusicSearchReq includes NetEase and Ximalaya only for the default programme category.
  if (kind === 'programSearch' && source === 'ALL' && category)
    return discover(
      kind,
      term,
      page,
      AbortSignal.any([signal, AbortSignal.timeout(6000)]),
      'ME',
      forceTags,
      category
    )
  if (kind === 'programSearch' && source === 'ME' && (page === 1 || category)) {
    const directory = programCategories(AbortSignal.any([signal, AbortSignal.timeout(3500)]))
    const ids = await directory.catch(() => new Map<string, string>())
    signal.throwIfAborted()
    if (category && !ids.has(category)) throw Error('schema category')
    const songs = await querySource(source, term, page, signal, ids.get(category))
    return { items: [], songs, more: songs.length >= 30, categories: [...ids.keys()] }
  }
  // Reset uses the Java empty-key modules without waiting for any tag directory.
  // The default KuGou New MV tab stays on the chronological MV-only channel.
  if (!term && source !== 'ALL' && isRecommendation(kind) && !(kind === 'mvTop' && source === 'KG')) {
    const params = presetTags(source, kind)['']
    if (params) {
      const base = () => plainPage(kind, term, page, signal, source)
      const filtered = taggedPage({ kind, term, page, signal, source }, params, base)
      // Some defaults also have a homepage, chart or editorial stream.
      if (
        (source === 'KG' && ['recommended', 'hot', 'hotSongs', 'newAlbum'].includes(kind)) ||
        (source === 'QQ' && kind === 'recommended') ||
        (source === 'ME' && kind === 'recommended') ||
        (source === 'DB' && kind === 'hotRadio') ||
        (source === 'NC' && kind === 'singers') ||
        (source === 'KW' && kind === 'singers' && page === 1)
      )
        return combineTagged([base(), filtered], signal)
      return filtered
    }
  }
  if (term && isRecommendation(kind)) {
    if (!supports(source, kind)) throw Error('source')
    const budget = source === 'ALL' ? AbortSignal.timeout(15000) : undefined
    const { table, failed } = await loadTagTable(kind, source, forceTags)
    signal.throwIfAborted()
    const match = (site: string) =>
      table.get(site)?.get(site === 'XM' && kind === 'hotRadio' ? term.replace(/^分类 - /, '') : term)
    const one = async (site: string, task: AbortSignal) => {
      const params = match(site)
      if (!params) throw Error('schema unavailable tag')
      const result = await taggedPage({ kind, term, page, signal: task, source: site }, params, () =>
        plainPage(kind, term, page, task, site)
      )
      if (site === 'XM') {
        const tags = await import('./radioGroups')
        result.categories = [...(await tags.radioGroups(task)).keys()]
      }
      return result
    }
    if (source !== 'ALL') return one(source, signal)
    const keys = sourcesFor(kind).filter((site) => match(site))
    if (!keys.length) return { items: [], songs: [], failed, more: false }
    return aggregate(kind, keys, signal, one, budget)
  }
  return plainPage(kind, term, page, signal, source)
}
export async function plainPage(
  kind: Kind,
  term: string,
  page: number,
  signal: AbortSignal,
  source: string
): Promise<Result> {
  if (kind === 'lzId') source = 'LZ'
  if (kind.endsWith('Id') && !/^[a-zA-Z0-9_-]{1,120}$/.test(term)) throw Error('id')
  if (!supports(source, kind)) throw Error('source')
  if (source === 'DT' && kind === 'albumId') return albumPictures(term, page, signal)
  if (source === 'DB' && (kind === 'radioId' || kind === 'radioPostersId'))
    return filmPictures(term, page, kind === 'radioPostersId', signal)
  if (kind.startsWith('user') && kind.endsWith('Id') && !validUserId(source, term)) throw Error('id')
  if (source === 'NC' && (kind === 'userWeekId' || kind === 'userAllId')) {
    const all = kind === 'userAllId'
    const data = await ncWeapi('v1/play/record', { uid: term, type: all ? 0 : 1 }, signal)
    const list = rows.parse(all ? data.allData : data.weekData)
    const offset = (page - 1) * 30
    const part = list
      .slice(offset, offset + 30)
      .map((r) => obj(r.song))
      .filter((t) => id.safeParse(t.id).success && t.name)
    return { ...songs(part), total: list.length, more: offset + 30 < list.length }
  }
  if (kind === 'songVideosId') return songVideos(source, term, page, signal)
  if (source === 'XM' && (kind === 'userDescId' || kind === 'radioDescId'))
    return ximalaya({ source, term, page, signal, kind })
  if (source === 'ME' && kind === 'userHotId') return missevan({ source, term, page, signal, kind })
  const extra = extendedProfile(source, kind, term, page, signal)
  if (extra) return extra
  if (subPages.some((k) => kind === k) || (kind === 'userId' && ['DB', 'DT', 'QQ'].includes(source)))
    return profile(source, kind, term, page, signal)
  if (kind === 'related') return related(source, term, signal)
  if (kind === 'comments') return comments(source, term, page, signal)
  if (source === 'ALL') {
    if (kind.endsWith('Id')) throw Error('source')
    const keys = sourcesFor(kind).filter((k) => page === 1 || pageable(k, kind))
    return aggregate(kind, keys, signal, (site, task) => discover(kind, term, page, task, site))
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
  const request = fn({ source, kind, term, page, signal })
  if (kind !== 'albumId' || page !== 1 || !['KG', 'QQ'].includes(source)) return request
  // The song list and descriptive metadata are separate on these sites.
  const details = albumFields(source, term, AbortSignal.any([signal, AbortSignal.timeout(3500)])).catch(
    () => undefined
  )
  const [result, fields] = await Promise.all([request, details])
  signal.throwIfAborted()
  return withAlbum(result, source, term, fields || { name: undefined })
}
async function albumFields(
  source: string,
  term: string,
  signal: AbortSignal
): Promise<AlbumFields | undefined> {
  if (source === 'KG') {
    const r = await get('https://mobiles.kugou.com/api/v3/album/info?version=9108&albumid=' + term, signal)
    const t = obj(r.data)
    if (Number(r.status) !== 1 || String(t.albumid) !== term) return
    return {
      id: t.albumid,
      name: t.albumname,
      by: t.singername,
      owner: t.singerid,
      tracks: t.songcount,
      plays: t.play_count,
      published: t.publishtime,
      image: t.imgurl,
      text: t.intro,
      tags: t.category
    }
  }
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
// Some catalogue workers also await shared caches. Stop waiting on cancellation
// without aborting a shared fill needed by a different page.
function timelyResult(signal: AbortSignal, read: () => Promise<Result>): Promise<Result> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason)
    signal.addEventListener('abort', stop, { once: true })
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted()
        return read()
      })
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', stop))
  })
}
async function aggregate(
  kind: Kind,
  keys: string[],
  signal: AbortSignal,
  one: (source: string, task: AbortSignal) => Promise<Result>,
  hallBudget?: AbortSignal
): Promise<Result> {
  // MultiCommonResultCallableExecutor.search shares one deadline across the
  // entire batch. Only caller cancellation should discard completed sites.
  const budget = sections.includes(kind)
    ? AbortSignal.timeout(6000)
    : isMusicHall(kind)
      ? hallBudget || AbortSignal.timeout(15000)
      : undefined
  const deadline = budget && AbortSignal.any([signal, budget])
  const batches: Result[] = [],
    failed: string[] = []
  let next = 0
  async function worker() {
    while (next < keys.length) {
      const index = next++,
        key = keys[index]
      signal.throwIfAborted()
      try {
        const task = deadline || AbortSignal.any([signal, AbortSignal.timeout(8000)])
        task.throwIfAborted()
        const value = await timelyResult(task, () => one(key, task))
        task.throwIfAborted()
        batches[index] = value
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
    ...(kind === 'programSearch' && { categories: [...new Set(ok.flatMap((x) => x.categories || []))] }),
    items: mixed(ok.map((x) => x.items)),
    songs: mixed(ok.map((x) => x.songs)),
    ...(kind === 'lyricSearch' && {
      lyricHits: Object.assign({}, ...ok.map((x) => x.lyricHits))
    }),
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
        (pageable(key, kind) || isRecommendation(kind)) &&
        !!batches[i] &&
        batches[i].more !== false &&
        (batches[i].items.length > 0 || batches[i].songs.length > 0 || batches[i].more === true)
    )
  }
}

function tile(raw: Record<string, unknown>, kind: Entity['kind']): Entity {
  const creator = dict.safeParse(raw.creator || raw.artist || raw.dj).data
  return {
    source: 'NC',
    kind,
    id: id.parse(raw.id ?? raw.userId),
    name: String(raw.name || raw.nickname || ''),
    by:
      kind === 'user'
        ? clean(raw.signature)
        : String(creator?.name || creator?.nickname || raw.updateFrequency || ''),
    ...(kind === 'playlist'
      ? { creatorId: clean(creator?.userId) || undefined, trackCount: resultCount(raw.trackCount) }
      : {}),
    ...(kind === 'user'
      ? { userStats: { fans: resultCount(raw.followeds), following: resultCount(raw.follows) } }
      : {}),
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
        { credits: credits(t.artists), videoType: t.type, mlogId: t.mlogId }
      )
    )
  })
  if (kind === 'lyricSearch') {
    const data = await ncSearch(term, 1006, page, signal)
    const entries = rows.parse(data.songs || [])
    const result = songs(entries)
    // decodeSongs discards malformed records. Join by service ID, never by position.
    const byId = new Map(entries.map((row) => [String(row.id), row.lyrics]))
    const lyricHits: NonNullable<Result['lyricHits']> = {}
    for (const song of result.songs) {
      const hit = lyricHit(term, byId.get(String(song.remote?.id ?? '')))
      if (hit) lyricHits[song.id] = hit
    }
    const total = resultCount(data.songCount)
    const more = total == null ? entries.length >= 30 : entries.length > 0 && offset + entries.length < total
    return { ...result, lyricHits, more }
  }
  if (kind === 'mvTop') {
    const area = recommendationParam('NC', kind, term)
    if (area) {
      const data = await get('mv/toplist?area=' + encodeURIComponent(area) + '&' + slice)
      const result = videos(data.data)
      return { ...result, more: typeof data.more === 'boolean' ? data.more : result.songs.length === 30 }
    }
    return videos((await get('mv/first?' + slice)).data)
  }
  if (kind === 'mv') {
    const mv = async () => videos((await ncSearch(term, 1004, page, signal)).mvs || [])
    const clips = async () => {
      const list = rowsOf((await ncSearch(term, 1014, page, signal)).videos)
      return videos(
        list.map((t) => ({
          ...t,
          id: t.vid,
          name: t.title,
          artistName: obj(rowsOf(t.creator)[0]).userName,
          duration: t.durationms,
          cover: t.coverUrl
        }))
      )
    }
    return combineTagged([mv(), clips()], signal)
  }
  if (kind === 'radio') return resource((await ncSearch(term, 1009, page, signal)).djRadios || [], 'radio')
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
      const response = await fetch(base + 'search/voice/get', {
        method: 'POST',
        signal,
        redirect: 'error',
        body: new URLSearchParams({
          keyword: term,
          scene: 'normal',
          offset: String((page - 1) * limit),
          limit: String(limit)
        })
      })
      const payload = dict.parse(json((await responseBytes(response)).toString('utf8')))
      if (payload.code !== 200) throw Error('schema ' + payload.code)
      const data = dict.parse(payload.data)
      programs = rows.parse(data.resources ?? []).map((item) => obj(item.baseInfo))
      total = Number(data.totalCount) || undefined
      more = total ? page * limit < total : programs.length === limit
    } else {
      if (kind === 'radioId') id.parse(term)
      const data =
        kind === 'program'
          ? await get('program/recommend/v1?' + slice)
          : await ncWeapi('dj/program/byradio', { radioId: term, offset, limit: 30, asc: false }, signal)
      programs = rows.parse(data.programs)
      if (kind === 'radioId') {
        if (programs.some((p) => obj(p.radio).id != null && String(obj(p.radio).id) !== term))
          throw Error('schema id')
        total = data.count == null ? undefined : Number(data.count)
        if (!Number.isSafeInteger(total) || (total ?? 0) < 0) total = undefined
        more =
          typeof data.more === 'boolean'
            ? data.more
            : total != null
              ? offset + programs.length < total
              : programs.length === 30
      }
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
            releaseId: obj(t.radio).id ?? (kind === 'radioId' ? term : undefined),
            fee: track.fee,
            canDownload: track.canDownload ?? t.canDownload,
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
    const simple = async () =>
      rowsOf(field(await ncWeapi('search/suggest/keyword', { s: term }, signal), 'result', 'allMatch')).map(
        (t) => clean(t.keyword)
      )
    const web = async () => {
      const r = obj((await ncWeapi('search/suggest/web', { s: term }, signal)).result)
      return [r.songs, r.artists, r.albums].flatMap(rowsOf).map((t) => clean(t.name))
    }
    return { items: [], songs: [], notes: await joinedHints([simple(), web()]) }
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
  if (kind === 'userId') {
    const data = await ncWeapi(
      'user/playlist',
      { uid: term, offset, limit: 30, includeVideo: true },
      signal
    )
    const result = resource(data.playlist, 'playlist')
    return { ...result, more: typeof data.more === 'boolean' ? data.more : result.items.length === 30 }
  }
  if (kind === 'albumId') {
    const data = await get('v1/album/' + term)
    const album = obj(data.album),
      artist = obj(album.artist)
    const tracks = rows.parse(data.songs)
    const result = songs(tracks.slice(offset, offset + 30))
    return withAlbum({ ...result, total: tracks.length, more: offset + 30 < tracks.length }, 'NC', term, {
      id: album.id,
      name: album.name,
      by: album.artists || artist.name,
      owner: artist.id,
      published: album.publishTime,
      company: album.company,
      image: album.picUrl,
      text: album.description || album.briefDesc,
      tags: album.tags || [album.type, album.subType],
      tracks: album.size || tracks.length
    })
  }
  if (kind === 'artistId') {
    const data = await get('v1/artist/songs?id=' + term + '&limit=30&offset=' + offset + '&order=hot')
    const found = songs(data.songs)
    const result = playlistPage(found, page, data.total, found.songs.length)
    return typeof data.more === 'boolean' ? { ...result, more: data.more } : result
  }
  const [type, key] = (
    {
      playlist: [1000, 'playlists'],
      album: [10, 'albums'],
      artist: [100, 'artists'],
      user: [1002, 'userprofiles']
    } as const
  )[kind]
  const data = await ncSearch(term, Number(type), page, signal)
  const result = resource(data[key] || [], kind)
  const total = Number(
    data[
      { playlist: 'playlistCount', album: 'albumCount', artist: 'artistCount', user: 'userprofileCount' }[
        kind
      ]
    ]
  )
  return { ...result, more: Number.isFinite(total) ? offset + 30 < total : result.items.length === 30 }
}
