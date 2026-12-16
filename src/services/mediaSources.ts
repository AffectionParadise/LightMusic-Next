import { fiveSingVideo } from './fiveSingApi'
import { canVerifyPlayback, hasPlaybackBlock, playbackRestricted } from '../shared/access'
import { qiDirectory } from './qiDirectory'
import { videoPart } from '../shared/related'
import type { MediaQuality } from '../shared/quality'
import { responseBytes, json } from './remote'
import { body, field, obj, rowsOf } from './providers'
import { kgTracker, qqVideo, qqVkey, qqMediaId, qqFile, radioTrack } from './mediaRequests'
import { biliSigned } from './searchApi'
import { get, qqRequest, type Row } from './catalogue'
import type { Local } from '../shared/model'
import { lizhiLyrics, qqDocuments } from './lyricFormats'
import { sourceLyrics } from './sourceLyrics'

export type Purpose = 'play' | 'download'
export class NotAvailable extends Error {
  constructor(
    readonly detail: 'playlist' | 'protected' | 'login' | 'unavailable' = 'unavailable',
    readonly vkeysCode?: number
  ) {
    super('来源未授权完整媒体或仅提供试听')
  }
}
// A successful, unrestricted reply with no link can use another URL service.
// Keep this distinct from explicit refusals, mismatches and preview-only replies.
export class EmptyMediaLink extends NotAvailable {}
function allowed(ok: unknown): asserts ok {
  if (!ok) throw new NotAvailable()
}
export function checkAccess(info: Row, purpose: Purpose) {
  allowed(!hasPlaybackBlock(info))
  if (purpose === 'download') {
    const set = (flag: unknown) => flag === true || flag === 'true' || Number(flag) > 0
    allowed(![info.onlyVipDownload, info.payDown, info.pay_for_download].some(set))
    allowed(
      ![info.can_download, info.canDownload, info.allowDownload].some(
        (v) => v === false || v === 'false' || Number(v) === 0
      )
    )
  }
}
function checkLength(song: Local, duration: unknown) {
  const seconds = Number(duration)
  if (seconds > 0 && song.duration > 0)
    allowed(seconds >= song.duration - Math.max(3, song.duration * 0.02))
}
export function checkMediaPath(u: URL) {
  allowed(!/\/(?:trial|preview|audition|trylisten|clip)(?:[./_-]|$)/i.test(u.pathname))
}
export function validatedUrl(raw: unknown) {
  const value = String(raw || '')
    .replace(/^\/\//, 'https://')
    .replace(/^http:/, 'https:')
  const u = URL.parse(value)
  allowed(u)
  checkMediaPath(u)
  return u.href
}
const musicHosts: Record<string, string[]> = {
  QI: ['91q.com', 'qianqian.com', 'audio04.dmhmusic.com'],
  YY: ['yinyuetai.com'],
  NC: ['music.163.com', 'music.126.net', 'vod.126.net'],
  KG: ['kugou.com', 'kgimg.com'],
  QQ: [
    'qqmusic.qq.com',
    'tc.qq.com',
    'qqmusic.com',
    'music.tc.qq.com',
    'video.qq.com',
    'video.gtimg.com',
    'v.qq.com'
  ],
  KW: ['kuwo.cn'],
  MG: ['migu.cn'],
  BI: ['bilivideo.com', 'bilivideo.cn', 'bilibili.com'],
  FS: ['kugou.com', 'kgimg.com'],
  XM: ['ximalaya.com', 'xmcdn.com'],
  ME: ['missevan.com'],
  FA: ['chatcyf.com'],
  HK: ['bdstatic.com'],
  HF: ['hifiti.net'],
  GG: ['gggmusic.com'],
  LZ: ['lizhinb.com', 'media.tinglizhi.com'],
  QS: ['douyinvod.com']
}
// Direct video files returned by each provider's HTTPS API. The two old
// KuGou hosts advertise HTTP only. Never downgrade a secure URL or follow
// a redirect into these exceptions, and never apply them to audio.
export function directVideoHost(source: string, u: URL) {
  if (u.port || u.username || u.password || u.hash) return false
  // GetMvUrls may advertise the legacy HTTP form of this MP4 CDN.
  // The HTTPS endpoint serves the same file. Keep it video-only.
  if (source === 'QQ')
    return (
      u.protocol === 'https:' && u.hostname === 'v0.stream.tencentmusic.com' && /\.mp4$/i.test(u.pathname)
    )
  if (source === 'KG' && u.protocol === 'https:' && u.hostname === 'kgv.stream.tencentmusic.com')
    return /^\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)?\.mp4$/i.test(u.pathname)
  if (source === 'KG')
    return (
      u.protocol === 'http:' &&
      (u.hostname === 'fsmvpc.kugou.com' || u.hostname === 'fsmvpc.tx.kugou.com') &&
      /^\/[a-zA-Z0-9_\/-]+\.mp4$/i.test(u.pathname)
    )
  return (
    source === 'LZ' && u.protocol === 'https:' && u.hostname === 'ykj-eos-wx2-01.eos-wuxi-3.cmecloud.cn'
  )
}
export function mediaHost(source: string, u: URL) {
  return (
    u.protocol === 'https:' &&
    !u.port &&
    !u.username &&
    !u.password &&
    Object.hasOwn(musicHosts, source) &&
    musicHosts[source].some((site) => u.hostname === site || u.hostname.endsWith('.' + site))
  )
}
export async function miguInfo(id: string, signal: AbortSignal) {
  if (!/^[a-z0-9_-]{1,120}$/i.test(id)) throw Error('id')
  const r = await get(
    'https://c.musicapp.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do?copyrightId=' +
      id +
      '&resourceType=2',
    signal
  )
  return rowsOf(r.resource)[0] || {}
}
// The fallback and Java's tracker are separate services. A busy fallback
// should not suppress an otherwise valid tracker response for the next song.
const kugouRetryAt = { tracker: 0, fallback: 0 }
function checkKugouLimit(service: keyof typeof kugouRetryAt, info: Row) {
  if (Number(info.errcode) === 1002) {
    kugouRetryAt[service] = Date.now() + 60000
    throw Error('HTTP 429')
  }
}
async function kugou(
  song: Local,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  requested: MediaQuality,
  backups: string[]
) {
  const enhanced = typeof requested === 'string'
  const hash = String(song.remote?.hash || song.remote?.id)
  allowed(/^[a-f0-9]{32}$/i.test(hash))
  if (!song.video && Date.now() < kugouRetryAt.tracker) throw Error('HTTP 429')
  const api = 'https://m.kugou.com/app/i/'
  if (song.video) {
    const info = await get(api + 'mv.php?cmd=100&ismp3=1&ext=mp4&hash=' + hash, signal)
    if (Number(info.errcode) === 1002) throw Error('HTTP 429')
    checkAccess(info, purpose)
    const mv = obj(info.mvdata)
    allowed(!info.play_limit_tips && !Number(info.pay_type))
    for (const [name, size] of [
      ['rq', 1080],
      ['sq', 720],
      ['hd', 480],
      ['sd', 480],
      ['le', 0]
    ] as const) {
      const clip = obj(mv[name])
      if (size <= quality && (clip.downurl || clip.backupdownurl)) {
        checkAccess(clip, purpose)
        return mirrors('KG', [clip.downurl, clip.backupdownurl].flat(), backups, true)
      }
    }
    throw new NotAvailable()
  }
  const tracker = await kgTracker(hash, requested, signal).catch((error) => {
    signal.throwIfAborted()
    if (error instanceof Error && error.message === 'HTTP 429') kugouRetryAt.tracker = Date.now() + 60000
    if (error instanceof Error && /HTTP (401|403|429|451)/.test(error.message)) throw error
    return undefined
  })
  if (tracker) {
    checkKugouLimit('tracker', tracker)
    // A refusal belongs to this recording. Falling through to getSongInfo
    // would turn it into a service-wide rate-limit error for the whole queue.
    allowed(
      Number(tracker.status) !== 2 && (tracker.priv_status == null || Number(tracker.priv_status) > 0)
    )
    checkAccess(tracker, purpose)
    allowed(!Number(tracker.pay_type) && !tracker.trial_url && !Number(tracker.is_free_part))
    const urls = Array.isArray(tracker.url)
      ? tracker.url
      : Number(tracker.status) === 1 && typeof tracker.url === 'string' && tracker.url
        ? [tracker.url]
        : []
    if (urls.length) {
      checkLength(song, tracker.timeLength || tracker.time_length)
      return mirrors('KG', urls, backups)
    }
  }
  if (Date.now() < kugouRetryAt.fallback) throw Error('HTTP 429')
  let empty = false
  const hashes = new Set([
    enhanced ? song.remote?.hrHash : '',
    quality >= 999000 ? song.remote?.sqHash : '',
    quality >= 192000 ? song.remote?.hqHash : '',
    hash
  ])
  for (const candidate of hashes) {
    if (typeof candidate !== 'string' || !/^[a-f0-9]{32}$/i.test(candidate)) continue
    const info = await get(api + 'getSongInfo.php?cmd=playInfo&hash=' + candidate, signal).catch(
      (error) => {
        if (error instanceof Error && error.message === 'HTTP 429')
          kugouRetryAt.fallback = Date.now() + 60000
        throw error
      }
    )
    checkKugouLimit('fallback', info)
    if (candidate === hash && info.status === 1 && !info.url) {
      checkAccess(info, purpose)
      allowed(
        !Number(info.pay_type) && !Number(info.is_trial) && !info.trial_url && !Number(info.is_free_part)
      )
      empty = true
    }
    if (
      info.status !== 1 ||
      !info.url ||
      Number(info.pay_type) ||
      Number(info.is_trial) ||
      info.trial_url ||
      Number(info.bitRate || 128) < 32
    )
      continue
    if (
      purpose === 'download' &&
      (Number(info.pay_for_download) || info.can_download === false || Number(info.can_download) === 0)
    )
      continue
    checkLength(song, info.timeLength)
    return validatedUrl(info.url)
  }
  if (empty) throw new EmptyMediaLink()
  throw new NotAvailable()
}
// Only mirrors returned for this exact rendition. Never retry a trial or change quality here.
function mirrors(provider: string, raw: unknown[], backups: string[], video = false) {
  const urls = new Set<string>()
  for (const candidate of raw) {
    if (typeof candidate !== 'string') continue
    const rawUrl = URL.parse(candidate.replace(/^\/\//, 'https://'))
    if (!rawUrl) continue
    if (rawUrl.protocol === 'http:' && !(video && directVideoHost(provider, rawUrl)))
      rawUrl.protocol = 'https:'
    if (!mediaHost(provider, rawUrl) && !(video && directVideoHost(provider, rawUrl))) continue
    try {
      checkMediaPath(rawUrl)
      urls.add(rawUrl.href)
    } catch (err) {
      if (!urls.size) throw err
      continue
    }
    if (urls.size === 3) break
  }
  const [primary, ...rest] = urls
  allowed(primary)
  backups.push(...rest)
  return primary
}
async function tencent(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  backups: string[],
  requested: MediaQuality
) {
  if (song.video) {
    const data = await qqVideo(id, signal)
    const mv = obj(data[id])
    checkAccess(mv, purpose)
    const max = quality >= 1440 ? 50 : quality >= 1080 ? 40 : quality >= 720 ? 30 : quality >= 480 ? 20 : 10
    const choices = rowsOf(mv.mp4)
      .filter((t) => Number(t.filetype) <= max)
      .sort((a, b) => Number(b.filetype) - Number(a.filetype))
    for (const t of choices) {
      const urls = [t.freeflow_url, t.url].flatMap((list) =>
        Array.isArray(list) ? [...list].reverse() : []
      )
      if (!urls.length) continue
      checkAccess(t, purpose)
      return mirrors('QQ', urls, backups, true)
    }
    throw new NotAvailable()
  }
  const verify = purpose === 'play' && canVerifyPlayback(song)
  allowed(verify || !playbackRestricted(song))
  if (purpose === 'download') allowed(!Number(song.remote?.payDown) && !song.remote?.suggestion)
  const embedded = String(song.remote?.mediaMid || '')
  const mid = /^[A-Za-z0-9]{1,64}$/.test(embedded) ? embedded : await qqMediaId(id, signal)
  // The provider default may be a low-rate AAC. Check intermediate tiers
  // only after a successful response with no address, never after a denial.
  const files = new Set([qqFile(mid, requested)])
  if (purpose === 'play' && quality >= 999000) {
    if (typeof requested === 'string') files.add(qqFile(mid, 999000))
    files.add(qqFile(mid, 320000))
  }
  files.add('')
  for (const name of files) {
    const r = await qqVkey(id, name, signal)
    const item = rowsOf(r.midurlinfo)[0]
    allowed(item && !Number(item.errtype) && !Number(item.is_trial) && !Number(item.is_pay))
    checkAccess(item, purpose)
    allowed(!item.freeTrialInfo && !item.trialInfo && (!item.songmid || item.songmid === id))
    if (!item.purl) continue
    if (verify) checkLength(song, item.duration)
    allowed(!/(?:^|\/)L(?:400|500)/i.test(String(item.purl)))
    const urls = (Array.isArray(r.sip) ? r.sip : []).map((host) =>
      typeof host === 'string'
        ? URL.parse(String(item.purl), host.replace(/^http:/, 'https:'))?.href
        : undefined
    )
    return mirrors('QQ', urls, backups)
  }
  throw new EmptyMediaLink()
}
async function bilibili(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  backups: string[]
) {
  if (!song.video) {
    allowed(/^\d+$/.test(id) && purpose === 'play')
    const r = obj(
      (await get('https://www.bilibili.com/audio/music-service-c/web/url?sid=' + id, signal)).data
    )
    allowed(!Number(r.vipType) && Array.isArray(r.cdns))
    checkAccess(r, purpose)
    return mirrors('BI', r.cdns, backups)
  }
  const part = videoPart(id)
  if (part) id = part.bvid
  allowed(/^BV[a-zA-Z0-9]+$/.test(id))
  const api = 'https://api.bilibili.com/x/'
  const view = await get(api + 'web-interface/view?bvid=' + id, signal)
  const info = obj(view.data)
  allowed(!Number(view.code) && (info.cid || (info.rights && info.bvid === id)))
  checkAccess(info, purpose)
  const rights = obj(info.rights)
  allowed(!Number(rights.pay) && !Number(rights.is_stein_gate) && !Number(rights.is_upower_exclusive))
  if (purpose === 'download') allowed(rights.download === 1)
  let pages = rowsOf(info.pages)
  if ((part || !info.cid) && !pages.length) {
    const list = await get(api + 'player/pagelist?bvid=' + id, signal)
    allowed(!Number(list.code))
    pages = rowsOf(list.data)
  }
  if (part) allowed(pages.some((p) => Number(p.page) === part.page && String(p.cid) === part.cid))
  const cid = part?.cid || info.cid || pages[0]?.cid
  allowed(/^[1-9]\d*$/.test(String(cid)))
  const qn = quality >= 1080 ? 116 : quality >= 720 ? 74 : quality >= 480 ? 32 : 16
  const result = await biliSigned('player/playurl', { bvid: id, cid: String(cid), qn: String(qn) }, signal)
  if (result.code != null && result.code !== 0) throw Error('schema ' + result.code)
  const data = obj(result.data)
  const parts = rowsOf(data.durl)
  allowed(parts.length === 1 && !data.is_preview && !data.is_pay)
  checkLength(song, Number(data.timelength) / 1000)
  const alternatives = parts[0].backup_url || parts[0].backupUrl
  const options = [parts[0].url, ...(Array.isArray(alternatives) ? alternatives : [])]
  checkAccess(data, purpose)
  return mirrors('BI', options, backups)
}
async function kuwo(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  enhanced: boolean
) {
  allowed(/^\d+$/.test(id))
  const verify = purpose === 'play' && canVerifyPlayback(song)
  allowed(verify || !playbackRestricted(song))
  if (purpose === 'download') allowed(!Number(song.remote?.payDown) && Number(song.remote?.download) !== 0)
  if (song.video) {
    const r = await get(
      'https://wapi.kuwo.cn/api/v1/www/music/playUrl?mid=' + id + '&type=mv&httpsStatus=1',
      signal
    )
    checkAccess(obj(r.data), purpose)
    return validatedUrl(obj(r.data).url)
  }
  // The catalogue mask is not a per-request decision. Ask the provider for the
  // preferred rendition and validate its response, including silent downgrades.
  const mask = String(song.remote?.payPlay || '0000')
  const rates =
    quality >= 999000
      ? [...(enhanced ? ['4000kflac'] : []), '2000kflac', '320kmp3', '128kmp3']
      : quality >= 192000
        ? ['320kmp3', '128kmp3']
        : ['128kmp3']
  for (const rate of rates) {
    const tier = rate.startsWith('128') ? 3 : rate.startsWith('320') ? 2 : rate.startsWith('4000') ? 0 : 1
    const flagged = mask.length === 4 && mask[tier] === '1'
    if (purpose === 'download' && flagged) continue
    const r = await get(
      'https://mobi.kuwo.cn/mobi.s?f=web&source=kwplayer_ar_5.0.0.0_B_jiakong_vh.apk&user=0&type=convert_url_with_sign&br=' +
        rate +
        '&rid=' +
        id,
      signal
    )
    const info = obj(r.data)
    if (verify || flagged) {
      allowed(r.code == null || [0, 200].includes(Number(r.code)))
      checkAccess(r, purpose)
      allowed(!Number(info.is_pay) && !info.freeTrialInfo && !info.trialInfo)
      allowed(!info.rid || String(info.rid).replace(/^MUSIC_/, '') === id)
      allowed(!info.url || !(song.duration > 0) || Number(info.duration) > 0)
    }
    checkAccess(info, purpose)
    if (!info.url) {
      allowed(
        (r.code == null || [0, 200].includes(Number(r.code))) &&
          !info.freeTrialInfo &&
          !info.trialInfo &&
          !Number(info.is_pay)
      )
      checkAccess(r, purpose)
      continue
    }
    if (String(info.url).includes('/n2/73/84/3759149332.mp3')) throw new NotAvailable()
    allowed(!Number(info.isPreview) && !Number(info.isTrial) && Number(info.bitrate || 128) >= 32)
    checkLength(song, info.duration)
    return validatedUrl(info.url)
  }
  throw new EmptyMediaLink()
}
async function migu(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  enhanced: boolean
) {
  const t = await miguInfo(id, signal)
  allowed(!Number(t.vipType) && !Number(t.auditionsType) && /^\d+$/.test(String(t.contentId)))
  if (t.copyrightId != null) allowed(String(t.copyrightId) === id)
  if (purpose === 'download') {
    const permission = [t.canDownload, t.isDownload].filter((v) => v != null)
    allowed(
      permission.length > 0 &&
        permission.every((v) => Number(v) === 1) &&
        !Number(t.vipDownload) &&
        !Number(t.needEncrypt)
    )
  }
  const rate = enhanced ? 'ZQ' : quality >= 999000 ? 'SQ' : quality >= 192000 ? 'HQ' : 'PQ'
  // The public PC listen endpoint requires a channel even for anonymous requests.
  const response = await fetch(
    'https://app.c.nf.migu.cn/MIGUM3.0/strategy/pc/listen/v1.0?scene=&netType=01&resourceType=2&copyrightId=' +
      id +
      '&contentId=' +
      t.contentId +
      '&toneFlag=' +
      rate,
    {
      signal,
      redirect: 'manual',
      headers: {
        channel: '0146832',
        language: 'Chinese',
        aversionid: '',
        token: '',
        ua: 'Android_migu',
        mode: 'android',
        os: 'Android 10'
      }
    }
  )
  const r = obj(json((await responseBytes(response)).toString('utf8')))
  const data = obj(r.data),
    info = obj(data.song)
  allowed(
    String(r.code) === '000000' &&
      !data.audition &&
      !data.isTrial &&
      !Number(data.freeListenType || 0) &&
      !Number(info.vipType || 0)
  )
  if (info.copyrightId) allowed(String(info.copyrightId) === id)
  checkLength(song, info.duration)
  return validatedUrl(data.url)
}
// Keep the site's anonymous session within this single same-origin request pair.
async function lizhiMedia(video: boolean, id: string, purpose: Purpose, signal: AbortSignal) {
  allowed(purpose === 'play')
  const root = 'https://www.lizhinb.com/api/v1/'
  const path = video ? 'video/play' : 'music/play'
  let payload: Record<string, unknown>
  if (video) {
    const episode = rowsOf((await get(root + 'videos/' + encodeURIComponent(id), signal)).episodes)[0]
    allowed(
      episode &&
        Number.isSafeInteger(episode.id) &&
        Number(episode.id) > 0 &&
        Array.isArray(episode.lines) &&
        episode.lines.includes('free')
    )
    payload = { episodeId: episode.id, line: 'free' }
  } else {
    allowed(/^\d{1,16}$/.test(id) && Number.isSafeInteger(Number(id)))
    payload = { trackId: Number(id), quality: 'standard', compact: true }
  }
  const session = await fetch(root + 'music/session', { signal, redirect: 'manual' })
  const info = obj(json((await responseBytes(session)).toString('utf8')))
  allowed(video || (Array.isArray(info.qualities) && info.qualities.includes('standard')))
  allowed(typeof info.csrf === 'string' && !!info.csrf && info.csrf.length <= 2048)
  const cookies = session.headers.getSetCookie().flatMap((raw) => {
    const [pair, ...attrs] = raw.split(/;\s*/)
    if (!/^[\w.-]+=[^;\s]+$/.test(pair)) return []
    for (const attr of attrs) {
      const j = attr.indexOf('='),
        key = attr.slice(0, j).toLowerCase(),
        value = attr.slice(j + 1)
      if (key === 'domain' && !/^(?:\.)?(?:www\.)?lizhinb\.com$/i.test(value)) return []
      if (key === 'path' && !new URL(root + path).pathname.startsWith(value)) return []
      if (key === 'max-age' && Number(value) <= 0) return []
    }
    return [pair]
  })
  allowed(cookies.length)
  const reply = await fetch(root + path, {
    signal,
    method: 'POST',
    redirect: 'manual',
    body: JSON.stringify(payload),
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Cookie: cookies.join('; '),
      'X-CSRF-TOKEN': info.csrf
    }
  })
  // A free line in the catalogue can still require a signed-in viewer.
  if (video && (reply.status === 401 || reply.status === 403)) {
    const reason = await responseBytes(new Response(reply.body), 16384)
      .then((b) => String(obj(json(b.toString('utf8'))).message || ''))
      .catch(() => '')
    if (reply.status === 401 || /登录|log\s*in|sign\s*in/i.test(reason)) throw new NotAvailable('login')
    throw Error('HTTP ' + reply.status)
  }
  const data = obj(json((await responseBytes(reply)).toString('utf8')))
  if (video && data.episodeId != null) allowed(String(data.episodeId) === String(payload.episodeId))
  checkAccess(data, purpose)
  allowed(!data.preview && !data.trial && typeof data.url === 'string' && data.url.startsWith('https://'))
  return validatedUrl(data.url)
}

async function sodaMedia(
  song: Local,
  id: string,
  quality: number,
  purpose: Purpose,
  signal: AbortSignal,
  backups: string[]
) {
  allowed(!song.video && /^\d{1,24}$/.test(id))
  const data = await get(
    'https://beta-luna.douyin.com/luna/h5/seo_track?track_id=' + id + '&device_platform=web',
    signal
  )
  const track = obj(field(data, 'seo_track', 'track')),
    labels = obj(track.label_info)
  allowed(String(track.id) === id && !labels.only_vip_playable && !labels.need_purchase && !track.is_trial)
  const download = purpose === 'download'
  allowed(!download || !labels.only_vip_download)
  const levels = ['medium', 'higher', 'highest', 'lossless', 'hi_res']
  const max =
    quality > 999000 ? 4 : quality >= 999000 ? 3 : quality >= 320000 ? 2 : quality > 128000 ? 1 : 0
  const levelsAllowed = levels
    .slice(0, max + 1)
    .reverse()
    .filter((level) => {
      const flags = obj(obj(labels.quality_map)[level])
      const permits = (kind: string) => {
        const rule = obj(flags[kind + '_detail'])
        const restricted = labels['quality_only_vip_can_' + kind]
        return (
          rule.need_purchase === false &&
          rule.need_vip === false &&
          (!Array.isArray(restricted) || !restricted.includes(level))
        )
      }
      return permits('play') && (!download || permits('download'))
    })
  allowed(levelsAllowed.length)
  const player = URL.parse(String(field(data, 'track_player', 'url_player_info')))
  allowed(player && player.origin === 'https://vod-luna.douyin.com' && !player.username && !player.password)
  const result = await get(player.href, signal)
  const choices = rowsOf(field(result, 'Result', 'Data', 'PlayInfoList'))
  for (const level of levelsAllowed) {
    const option = choices.find(
      (row) => row.Quality === level && !row.EncryptionMethod && !row.PlayAuth && !row.IsTrial
    )
    if (!option || !(Number(option.Duration) > 0)) continue
    checkLength(song, option.Duration)
    checkLength({ ...song, duration: Number(track.duration) / 1000 }, option.Duration)
    const media = URL.parse(String(option.MainPlayUrl))
    if (media && mediaHost('QS', media)) return mirrors('QS', [media.href, option.BackupPlayUrl], backups)
  }
  throw new NotAvailable()
}
function fullAccess(data: Row, purpose: Purpose) {
  const flags = [
    'isVip',
    'isPay',
    'payType',
    'needPay',
    'isTrial',
    'trial',
    'isPreview',
    'previewOnly',
    'isEncrypted',
    'isDrm'
  ]
  allowed(
    !flags.some(
      (key) =>
        data[key] !== undefined && !['0', 'false', '', 'null'].includes(String(data[key]).toLowerCase())
    )
  )
  if (purpose === 'download')
    allowed(
      [data.canDownload, data.allowDownload, data.isDownload].some((flag) => Number(flag) === 1) &&
        ![data.canDownload, data.allowDownload, data.isDownload].some((flag) => Number(flag) === 0)
    )
}
async function thousandMedia(
  song: Local,
  id: string,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose
) {
  const r = song.video
    ? await qiDirectory('video/info', { assetCode: id }, signal)
    : await qiDirectory(
        'song/tracklink',
        {
          TSID: id,
          rate: quality >= 999000 ? '3000' : quality >= 192000 ? '320' : '128'
        },
        signal
      )
  const data = song.video ? rowsOf(r.data)[0] : obj(r.data)
  allowed(data)
  const returned = song.video ? data.assetCode : data.TSID
  allowed(returned == null || String(returned) === id)
  fullAccess(data, purpose)
  if (!song.video) {
    allowed(
      data.isVip != null &&
        Number(data.isVip) === 0 &&
        data.path &&
        data.path !== obj(data.trail_audio_info).path
    )
    checkLength(song, data.duration)
    return validatedUrl(data.path)
  }
  const sizes: Record<string, number> = { r2k: 1440, r1080: 1080, r720: 720, r480: 480, r360: 0 }
  const rates = rowsOf(data.allRate)
    .filter((t) => t.path && sizes[String(t.resolution)] <= quality)
    .sort((a, b) => sizes[String(b.resolution)] - sizes[String(a.resolution)])
  for (const entry of rates) {
    fullAccess(entry, 'play')
    if (Number(entry.canDownload) === 0 && purpose === 'download') continue
    return validatedUrl(entry.path)
  }
  throw new NotAvailable()
}
async function yinyuetai(song: Local, id: string, signal: AbortSignal, quality: number, purpose: Purpose) {
  allowed(song.video && /^\d{1,24}$/.test(id))
  const data = obj((await get('https://video-api.yinyuetai.com/video/get?id=' + id, signal)).data)
  const clip = obj(data.fullClip)
  fullAccess(data, purpose)
  fullAccess(clip, 'play')
  if (purpose === 'download') allowed(Number(clip.canDownload) !== 0)
  checkLength(song, clip.duration)
  for (const t of rowsOf(clip.urls)) {
    const streamType = Number(t.streamType)
    if (
      !Number.isInteger(streamType) ||
      streamType < 0 ||
      !t.url ||
      (quality >= 1080 ? streamType > 1 : streamType <= 1)
    )
      continue
    fullAccess(t, 'play')
    if (purpose === 'download' && Number(t.canDownload) === 0) continue
    return validatedUrl(t.url)
  }
  throw new NotAvailable()
}
export async function resolveMedia(
  song: Local,
  signal: AbortSignal,
  requested: MediaQuality,
  purpose: Purpose,
  backups: string[] = []
) {
  checkAccess(song.remote || {}, purpose)
  const enhanced = typeof requested === 'string'
  const quality = enhanced ? 999000 : requested
  const id = String(song.remote?.id)
  allowed(/^[a-z0-9_-]{1,120}$/i.test(id))
  switch (song.source) {
    case 'QI':
      return thousandMedia(song, id, signal, quality, purpose)
    case 'YY':
      return yinyuetai(song, id, signal, quality, purpose)
    case 'LZ':
      return lizhiMedia(!!song.video, id, purpose, signal)
    case 'QS':
      return sodaMedia(song, id, enhanced ? 1000000 : quality, purpose, signal, backups)
    case 'FA': {
      if (!song.video) {
        const track = await radioTrack(id, signal)
        allowed(track)
        checkAccess(track, purpose)
        return validatedUrl(track.url)
      }
      allowed(song.video && /^\d+$/.test(id))
      const { load } = await import('cheerio')
      const $ = load(await body('https://www.chatcyf.com/topics/' + id + '/', signal))
      if (purpose === 'download') allowed(!/nodownload/i.test($('video').attr('controlslist') || ''))
      return validatedUrl($('video source[src], video[src]').first().attr('src'))
    }
    case 'FS': {
      allowed(song.video && /^\d+$/.test(id))
      const data = await fiveSingVideo(id, signal)
      checkAccess(data, purpose)
      const levels: Record<string, number> = { 超清: 720, 高清: 480, 标清: 0 }
      const urls = rowsOf(data.data)
        .filter((t) => levels[String(t.title)] <= quality)
        .sort((a, b) => levels[String(b.title)] - levels[String(a.title)])
      checkAccess(urls[0] || {}, purpose)
      return validatedUrl(urls[0]?.url)
    }
    case 'HK': {
      allowed(song.video && /^\d+$/.test(id))
      const r = await get('https://haokan.baidu.com/v?vid=' + id + '&_format=json', signal)
      const meta = obj(field(r, 'data', 'apiData', 'curVideoMeta'))
      allowed(!Number(meta.is_pay_column) && !Number(meta.is_preview))
      if (purpose === 'download') allowed(Number(meta.canDownload) === 1)
      const levels: Record<string, number> = { '1080p': 1080, sc: 720, hd: 480, sd: 0 }
      const rows = rowsOf(meta.clarityUrl)
        .filter((t) => levels[String(t.key)] <= quality)
        .sort((a, b) => levels[String(b.key)] - levels[String(a.key)])
      return validatedUrl(rows[0]?.url)
    }
    case 'KG':
      return kugou(song, signal, quality, purpose, requested, backups)
    case 'QQ':
      return tencent(song, id, signal, quality, purpose, backups, requested)
    case 'KW':
      return kuwo(song, id, signal, quality, purpose, enhanced)
    case 'BI':
      return bilibili(song, id, signal, quality, purpose, backups)
    case 'MG':
      return migu(song, id, signal, quality, purpose, enhanced)
    default:
      throw new NotAvailable()
  }
}
export async function extraLyrics(t: Local, signal: AbortSignal) {
  const id = String(t.remote?.id)
  if (t.video || !/^[a-z0-9_-]{1,120}$/i.test(id)) return
  if (t.source === 'QQ') {
    const timedSignal = AbortSignal.any([signal, AbortSignal.timeout(3300)])
    try {
      const song = await qqRequest(
        'music.pf_song_detail_svr',
        'get_song_detail_yqq',
        { song_mid: id },
        timedSignal
      )
      const musicId = String(field(song, 'track_info', 'id'))
      if (/^\d+$/.test(musicId)) {
        const xml = await body(
          'https://c.y.qq.com/qqmusic/fcgi-bin/lyric_download.fcg?version=15&miniversion=82&lrctype=4&musicid=' +
            musicId,
          timedSignal
        )
        const { main, translation, roman } = await qqDocuments(xml)
        const result = await sourceLyrics(main, undefined, translation, roman)
        if (/\[\d+:\d+/.test(result.lyric)) return result
      }
    } catch {
      signal.throwIfAborted()
    }
    const data = await qqRequest(
      'music.musichallSong.PlayLyricInfo',
      'GetPlayLyricInfo',
      { songMID: id, trans: 1, roma: 1 },
      signal
    )
    const text = (k: keyof Row) => {
      const raw = data[k]
      if (typeof raw !== 'string' || raw.length > 4000000) return
      const s = Buffer.from(raw, 'base64').toString('utf8')
      if (/\[\d+:\d+/.test(s)) return s
    }
    const lyric = text('lyric')
    if (lyric) return sourceLyrics(lyric, undefined, text('trans'), text('roma'))
  }
  if (t.source === 'MG') {
    const info = await miguInfo(id, signal)
    if (info.mrcUrl) {
      try {
        const url = new URL(validatedUrl(info.mrcUrl))
        if (mediaHost('MG', url)) {
          const raw = await body(url.href, AbortSignal.any([signal, AbortSignal.timeout(2800)]))
          const result = await sourceLyrics(
            raw,
            /^\s*[a-f0-9]+\s*$/i.test(raw) || /^\[\d+,\d+\]/m.test(raw) ? 'mrc' : undefined
          )
          if (/\[\d+:\d+/.test(result.lyric)) return result
        }
      } catch {
        signal.throwIfAborted()
      }
    }
    if (!info.lrcUrl) return
    const u = new URL(validatedUrl(info.lrcUrl))
    if (!mediaHost('MG', u)) return
    const lyric = await body(u.href, signal)
    if (/\[\d+:\d+/.test(lyric)) return sourceLyrics(lyric)
  }
  if (t.source === 'LZ' && /^\d+$/.test(id)) {
    const data = await get(
      'https://www.lizhinb.com/api/v1/music/lyrics/' + id + '?quality=standard',
      signal
    )
    const lines = rowsOf(data.lines ?? field(data, 'data', 'lines')).map(({ time, text }) => ({
      time,
      text
    }))
    if (lines.length && lizhiLyrics({ lines })) return sourceLyrics(JSON.stringify({ lines }), 'json')
    const lyric = lizhiLyrics(data)
    if (lyric) return sourceLyrics(lyric)
  }
}
