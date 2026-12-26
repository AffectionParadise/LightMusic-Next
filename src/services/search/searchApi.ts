import { ncRead, canRetry } from '../integrations/neteaseRead'
import { ncEapi, ncWeapi } from '../integrations/neteaseApi'
import { createHash, randomInt, randomUUID } from 'node:crypto'
import { body, clean, json, obj, responseBytes, rowsOf } from '../media/remote'

const md5 = (s: string) => createHash('md5').update(s).digest('hex')
// Java's BiReqBuilder derives the query signature from the current public navigation response.
export async function biliSearch(term: string, kind: 'user' | 'mv', page: number, signal: AbortSignal) {
  return biliSigned(
    'web-interface/wbi/search/type',
    { keyword: term, page: String(page), search_type: kind === 'mv' ? 'video' : 'bili_user' },
    signal
  )
}
export async function biliSigned(
  path:
    | 'web-interface/wbi/search/type'
    | 'web-interface/wbi/search/square'
    | 'web-interface/wbi/search/default'
    | 'player/wbi/playurl'
    | 'v2/reply/wbi/main'
    | 'space/wbi/arc/search'
    | 'polymer/web-space/home/seasons_series',
  params: Record<string, string>,
  signal: AbortSignal,
  options: {
    fetch?: (url: string, init: RequestInit) => Promise<Response>
    referer?: string
  } = {}
) {
  const base = 'https://api.bilibili.com/x/'
  const referer = options.referer ||
    ((path === 'space/wbi/arc/search' || path === 'polymer/web-space/home/seasons_series') && /^[1-9]\d{0,22}$/.test(params.mid)
      ? 'https://space.bilibili.com/' + params.mid
      : 'https://search.bilibili.com/')
  const transport = options.fetch ?? fetch
  async function read(path: string) {
    const r = await transport(base + path, {
      signal,
      redirect: 'error',
      ...(options.fetch ? {} : { credentials: 'omit' }),
      headers: {
        Referer: referer,
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 Edg/144.0.0.0'
      }
    })
    return obj(json((await responseBytes(r)).toString('utf8')))
  }
  const nav = await read('web-interface/nav')
  if ([-403, -352, -412, -429].includes(Number(nav.code)))
    throw Error('restricted', { cause: Number(nav.code) })
  const img = obj(obj(nav.data).wbi_img)
  const keys = [img.img_url, img.sub_url]
    .map((url) => String(url).match(/\/([a-z0-9]{32})\.png/)?.[1])
    .join('')
  if (keys.length !== 64) throw Error('schema ' + nav.code)
  const salt = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14,
    39, 12, 38, 41, 13
  ]
    .map((i) => keys[i])
    .join('')
  const args = new URLSearchParams({ ...params, wts: String(Math.floor(Date.now() / 1000)) })
  args.sort()
  const query = args.toString().replaceAll('+', '%20')
  return read(path + '?' + query + '&w_rid=' + md5(query + salt))
}

let programs: { time: number; ids: Map<string, string> } | undefined
export async function programCategories(signal: AbortSignal) {
  if (programs && Date.now() - programs.time < 600000) return programs.ids
  const groups = rowsOf(json(await body('https://www.missevan.com/sound/getcatalogleaves', signal)))
  const ids = new Map<string, string>()
  for (const group of groups) {
    for (const child of Object.values(obj(group.son))) {
      const name = clean(obj(child).catalog_name),
        id = clean(obj(child).id)
      if (name && name.length <= 100 && /^\d+$/.test(id)) ids.set(name, id)
    }
  }
  if (ids.size) programs = { time: Date.now(), ids }
  return ids
}

// Use the public app/version fields of QsReqBuilder, without persistent device identifiers.
export function sodaSearchUrl(kind: string, term: string, page: number) {
  const params = new URLSearchParams({
    q: term,
    cursor: String((page - 1) * 20),
    count: '20',
    device_platform: 'android',
    os: 'android',
    channel: 'xiaomi_8478_64',
    aid: '386088',
    app_name: 'luna',
    version_code: '100198030',
    version_name: '19.8.0',
    manifest_version_code: '100198030',
    update_version_code: '100198030',
    language: 'zh',
    os_api: '35',
    os_version: '15',
    package: 'com.luna.music',
    tz_name: 'Asia/Shanghai',
    tz_offset: '28800',
    _rticket: String(Date.now())
  })
  return 'https://api.qishui.com/luna/search/' + kind + '?' + params
}

export function kuwoSongs(word: string, page: number) {
  // Omitting vermerge, cluster or strategy changes both ranking and the returned versions.
  return (
    'https://search.kuwo.cn/r.s?' +
    new URLSearchParams({
      client: 'kt',
      all: word,
      pn: String(page - 1),
      rn: '30',
      uid: '794762570',
      ver: 'kwplayer_ar_9.2.2.1',
      vipver: '1',
      show_copyright_off: '1',
      newver: '1',
      ft: 'music',
      cluster: '0',
      strategy: '2012',
      encoding: 'utf8',
      rformat: 'json',
      vermerge: '1',
      mobi: '1',
      issubtitle: '1'
    })
  )
}

// The system transport follows the desktop proxy and DNS configuration. Use
// it only for a temporary transport error, never to retry an authorization
// failure, rate limit, certificate error, cancellation or a valid empty page.
type SearchFetch = (url: string, init: RequestInit) => Promise<Response>
let desktopSearch: SearchFetch | undefined
export function setDesktopSearchTransport(transport?: SearchFetch) {
  desktopSearch = transport
}

// The resource endpoint caps each batch at 20. Keep the 30-row windows of cloudsearch.
export async function ncLyricPage(term: string, page: number, signal: AbortSignal) {
  const start = (page - 1) * 30
  const songs = new Map<string, Record<string, unknown>>()
  let offset = Math.floor(start / 20) * 20,
    total: number | undefined
  for (let attempt = 0; attempt < 3 && offset < start + 30; attempt++) {
    signal.throwIfAborted()
    const r = await ncWeapi('search/resource/lyric', { keyword: term, limit: 20, offset }, signal)
    const data = obj(r.data)
    if (!Array.isArray(data.resources)) throw Error('schema')
    const raw = data.resources.slice(0, start + 30 - offset)
    const batch = raw.slice(Math.max(0, start - offset))
    if (Number.isSafeInteger(data.totalCount)) total = Number(data.totalCount)
    const before = songs.size
    for (const row of rowsOf(batch)) {
      const song = obj(row.song)
      if (!/^[1-9]\d{0,22}$/.test(String(song.id)) || !song.name) continue
      songs.set(String(song.id), { ...song, lyrics: row.matchedLyric || row.lyric || row.highlightText })
    }
    offset += raw.length
    if (songs.size === before || !batch.length) {
      total = start + songs.size
      break
    }
    if (total != null && offset >= total) break
    if (total == null && raw.length < 20 && !data.more) break
  }
  return { songs: [...songs.values()], songCount: total, consumed: offset - start }
}

export async function ncSearch(term: string, type: number, page: number, signal: AbortSignal) {
  signal.throwIfAborted()
  const payload = { s: term, type, offset: (page - 1) * 30, limit: 30, total: true }
  async function cloudSearch(timeout: number, transport?: SearchFetch) {
    const attempt = AbortSignal.any([signal, AbortSignal.timeout(timeout)])
    const result = await ncEapi('/api/cloudsearch/pc', payload, attempt, transport)
    if (result.code != null && result.code !== 200) throw Error('schema ' + result.code)
    if (!result.result || typeof result.result !== 'object' || Array.isArray(result.result))
      throw Error('schema')
    return obj(result.result)
  }
  try {
    return await cloudSearch(3200)
  } catch (error) {
    signal.throwIfAborted()
    if (!canRetry(error, signal)) throw error
    if (type === 1006) return obj(await ncLyricPage(term, page, signal))
    // The public web endpoint does not implement MV or short video search.
    if (type === 1004 || type === 1014) {
      if (!desktopSearch) throw error
      return cloudSearch(4500, desktopSearch)
    }
    const retry = AbortSignal.any([signal, AbortSignal.timeout(4500)])
    const transport = desktopSearch ?? fetch
    const body = new URLSearchParams({
      s: term,
      type: String(type),
      limit: '30',
      offset: String(payload.offset),
      total: 'true'
    })
    const web = async () => {
      const response = await transport('https://music.163.com/api/search/get/web', {
        method: 'POST',
        redirect: 'error',
        signal: retry,
        credentials: 'omit',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: 'https://music.163.com/' },
        body: body.toString()
      })
      const data = obj(json((await responseBytes(response)).toString('utf8')))
      if ([301, 401, 403, 405, 412, -352].includes(Number(data.code))) throw Error('restricted')
      if (Number(data.code) === 429) throw Error('HTTP 429')
      if (
        Number(data.code) !== 200 ||
        !data.result ||
        typeof data.result !== 'object' ||
        Array.isArray(data.result)
      )
        throw Error('schema ' + data.code)
      return obj(data.result)
    }
    try {
      return await web()
    } catch (failure) {
      if (type !== 1 || !canRetry(failure, signal)) throw failure
      const last = await ncRead('search/get?' + body.toString(), signal)
      if (!Array.isArray(obj(last.result).songs)) throw Error('schema')
      return obj(last.result)
    }
  }
}

export async function miguSearch(term: string, kind: string, page: number, signal: AbortSignal) {
  const deviceId = '963B7AA0D21511ED807EE5846EC87D20',
    timestamp = String(Date.now())
  const sign = md5(
    term +
      '6cdc72a439cef99a3418d2a78aa28c73' +
      'yyapp2d16148780a1dcc7408e06336b98cfd50' +
      deviceId +
      timestamp
  )
  const song = Number(kind === 'song')
  const searchSwitch = JSON.stringify({
    song,
    album: Number(kind === 'album'),
    singer: Number(kind === 'artist'),
    tagSong: song,
    mvSong: Number(kind === 'mv'),
    bestShow: 0,
    songlist: Number(kind === 'playlist'),
    lyricSong: Number(kind === 'lyricSearch')
  })
  const args = new URLSearchParams({
    isCorrect: '0',
    isCopyright: '1',
    searchSwitch,
    text: term,
    pageNo: String(page),
    pageSize: '30',
    sort: '0',
    sid: 'USS'
  })
  const r = await fetch('https://jadeite.migu.cn/music_search/v3/search/searchAll?' + args, {
    signal,
    redirect: 'error',
    headers: { uiVersion: 'A_music_3.6.1', deviceId, timestamp, sign, channel: '0146921' }
  })
  return obj(json((await responseBytes(r)).toString('utf8')))
}

// Same desktop request signature as QqCrypto.zzcSign in the Java client.
function qqSearchSignature(payload: string) {
  const digest = createHash('sha1').update(payload).digest()
  const hex = digest.toString('hex')
  const pick = (indices: number[]) => indices.map((i) => hex[i]).join('')
  const salt = [
    89, 39, 179, 150, 218, 82, 58, 252, 177, 52, 186, 123, 120, 64, 242, 133, 143, 161, 121, 179
  ]
  const mixed = Buffer.from(digest.map((byte, i) => byte ^ salt[i]))
    .toString('base64')
    .replace(/[+/=]/g, '')
  return (
    'zzc' +
    pick([23, 14, 6, 36, 16, 7, 19]) +
    mixed +
    pick([16, 1, 32, 12, 19, 27, 8, 5])
  ).toLowerCase()
}
export async function qqSearch(query: string, type: number, page: number, signal: AbortSignal) {
  const payload = {
    comm: {
      _channelid: '0',
      _os_version: '6.2.9200-2',
      ct: '19',
      cv: '2151',
      guid: '1F70E520B2EAA7D25E11760783C53CA9',
      patch: '118',
      psrf_access_token_expiresAt: 0,
      psrf_qqaccess_token: '',
      psrf_qqopenid: '',
      psrf_qqqunionid: '',
      tmeAppID: 'qqmusic',
      tmeLoginType: 0,
      uin: '0',
      wid: '7223299733393904640'
    },
    req: {
      module: 'music.search.SearchCgiService',
      method: 'DoSearchForQQMusicDesktop',
      param: {
        searchid:
          randomUUID().replaceAll('-', '').toUpperCase() + String(randomInt(100000)).padStart(5, '0'),
        search_type: type,
        query,
        page_num: page,
        num_per_page: 30,
        highlight: 0,
        grp: 1,
        remoteplace: 'txt.newclient.top'
      }
    }
  }
  const url = 'https://u.y.qq.com/cgi-bin/musics.fcg?sign=' + qqSearchSignature(JSON.stringify(payload))
  const data = obj(json(await body(url, signal, payload)))
  if (Number(data.code || obj(data.req).code || 0) !== 0)
    throw Error('schema ' + (data.code || obj(data.req).code))
  return data
}
