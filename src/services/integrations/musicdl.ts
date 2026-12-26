import { resolverReady, resolverFailed } from './resolverBackoff'
import { createHash } from 'node:crypto'
import type { Local } from '../../shared/model'
import { hasPlaybackBlock, playbackRestricted, explicitDownload } from '../../shared/access'
import { netEaseLevel, type MediaQuality } from '../../shared/quality'
import { checkAccess, mediaHost, validatedUrl, type Purpose } from '../media/mediaSources'
import { body, json, obj, responseBytes } from '../media/remote'

// Independent HTTP adapters for the ID-based protocols listed in docs/musicdl.md.
// A resolver never receives a search term, file path, browser session or media range.
type Info = Record<string, unknown>
type Request = {
  url: string
  mode?: 'text' | 'redirect'
  form?: URLSearchParams
  afterMediaFailure?: boolean
}
type Recording = { source: 'NC' | 'KG' | 'KW' | 'QQ' | 'FS'; id: string }

function blocked(info: Info) {
  return (
    hasPlaybackBlock(info) ||
    !!(
      info.freeTrialInfo ||
      info.trialInfo ||
      info.trial_url ||
      info.playAuth ||
      [
        info.fee,
        info.privilege,
        info.is_pay,
        info.isvip,
        info.ispay,
        info.isFreePart,
        info.pay,
        info.isPayPlay,
        info.pay_type,
        info.payType,
        info.is_free_part,
        info.isPaid,
        info.preview,
        info.trial,
        info.vipType
      ].some((v) => v === 'true' || Number(v) > 0)
    )
  )
}

function recording(t: Local, external: boolean): Recording | undefined {
  const meta = t.remote
  if (!meta || t.video || t.path || playbackRestricted(t) || meta.suggestion || meta.programId) return
  const source = t.source
  if (source !== 'KG' && source !== 'FS' && !external) return
  const id = String(meta.id || '')
  if (source === 'KG') {
    const hash = String(meta.hash || id)
    if (/^[a-f0-9]{32}$/i.test(hash)) return { source, id: hash }
  }
  if (source === 'FS' && /^(?:yc|fc|bz)_\d{1,22}$/.test(id)) return { source, id }
  if (source === 'QQ' && /^[A-Za-z0-9]{1,64}$/.test(id)) return { source, id }
  if ((source === 'NC' || source === 'KW') && /^[1-9]\d{0,21}$/.test(id)) return { source, id }
}

// 5sing also exposes a current, per-recording download decision on the song page.
async function fiveSingDownload(id: string, signal: AbortSignal) {
  const [kind, key] = id.split('_')
  const page = await body('https://5sing.kugou.com/' + kind + '/' + key + '.html', signal)
  return /<em>\s*下载设置[：:]\s*<\/em>\s*免费下载\s*<\/li>/i.test(page)
}

function requests({ source, id }: Recording, quality: MediaQuality, purpose: Purpose): Request[] {
  const level = netEaseLevel(quality)
  const rate = typeof quality === 'string' || quality >= 999000 ? 999 : quality >= 192000 ? 320 : 128
  const haitang = (name: string, tier: string) => ({
    url: 'https://musicapi.haitangw.net/music/' + name + '.php?id=' + id + '&level=' + tier + '&type=json'
  })
  switch (source) {
    case 'NC':
      return [
        haitang('wy', level),
        {
          url: 'https://metings.qjqq.cn/Song_V1',
          form: new URLSearchParams({ url: id, level, type: 'json' })
        },
        { url: 'https://api.bileizhen.top/api/netease?id=' + id + '&level=' + level, mode: 'redirect' },
        {
          url:
            'https://api.qijieya.cn/meting/?server=netease&type=url&id=' +
            id +
            '&br=' +
            (rate === 999 ? 400 : rate),
          mode: 'redirect'
        },
        {
          url:
            'https://metingapi.nanorocky.top/?server=netease&type=url&id=' +
            id +
            '&br=' +
            (rate === 999 ? 2000 : rate),
          mode: 'redirect'
        },
        { url: 'https://api.byfuns.top/1/?id=' + id + '&level=' + level, mode: 'text' }
      ]
    case 'QQ':
      return [{ url: 'https://api.xunhuisi.store/API/QQMusic/Song.php?mid=' + id + '&type=json' }]
    case 'KW': {
      const tier = rate === 999 ? 'lossless' : level
      return [
        haitang('kw', tier),
        { url: 'https://music.nxinxz.com/kw.php?id=' + id + '&level=' + tier + '&type=json' },
        // The higher rendition occasionally points at a short error jingle.
        // Ask for standard quality only when opening that CDN failed.
        ...(tier === 'standard'
          ? []
          : [
              {
                url: 'https://music.nxinxz.com/kw.php?id=' + id + '&level=standard&type=json',
                afterMediaFailure: true
              }
            ])
      ]
    }
    case 'KG': {
      const key = createHash('md5')
        .update(id + 'kgcloudv2')
        .digest('hex')
      const query = new URLSearchParams({
        cdnBackup: '1',
        behavior: purpose === 'download' ? 'download' : 'play',
        pid: '1',
        cmd: '21',
        appid: '1001',
        hash: id,
        key
      })
      return [{ url: 'https://trackercdn.kugou.com/i/v2/?' + query }]
    }
    case 'FS': {
      const [songtype, songid] = id.split('_')
      // This is a fixed legacy provider host, just like fiveSingApi. Only its HTTPS CDN may serve audio.
      return [
        {
          url:
            'http://mobileapi.5sing.kugou.com/song/getSongUrl?' + new URLSearchParams({ songid, songtype })
        }
      ]
    }
  }
}

async function read(request: Request, signal: AbortSignal): Promise<Info> {
  const { url, form, mode } = request
  const response = await fetch(url, {
    signal,
    credentials: 'omit',
    redirect: 'manual',
    ...(form ? { method: 'POST', body: form, headers: { Referer: new URL('/', url).href } } : {})
  })
  // Meting may send a direct 302 or a JSON response. Never follow an arbitrary Location.
  if (mode === 'redirect' && [301, 302, 303, 307, 308].includes(response.status)) {
    await response.body?.cancel()
    return { url: response.headers.get('location') }
  }
  const body = (await responseBytes(response, 256 * 1024)).toString('utf8').trim()
  return mode === 'text' ? { url: body } : obj(json(body))
}

function matches({ source, id }: Recording, info: Info, t: Local, purpose: Purpose) {
  if (Number(info.payPlay) > 0 || blocked(info) || info.success === false || info.success === 'false')
    return false
  checkAccess(info, purpose)
  const mobileSuccess = source === 'FS' && Number(info.code) === 1000 && info.success === true
  if (info.code != null && !mobileSuccess && ![0, 200].includes(Number(info.code))) return false
  if (info.status != null && ![0, 1, 200].includes(Number(info.status))) return false
  if (source !== 'QQ' && !sameRecording(source, id, info)) return false
  const duration = String(info.duration ?? info.timeLength ?? info.song_play_time ?? '')
  const clock = /^(\d+)(?:分|:)(\d+)秒?$/.exec(duration)
  const length = clock ? Number(clock[1]) * 60 + Number(clock[2]) : Number(duration)
  const seconds = length >= 10000 ? length / 1000 : length
  return !(t.duration > 0 && seconds > 0 && Math.abs(t.duration - seconds) > Math.max(4, t.duration * 0.03))
}

// Some services return HTTP 200 and a candidate URL even for a nonexistent
// MID. Require positive identity across the envelope and the chosen item.
function matchesQQ(id: string, reply: Info, data: Info) {
  let found = false
  for (const row of reply === data ? [reply] : [reply, data]) {
    for (const mid of [row.mid, row.songmid, row.song_mid, row.songMid]) {
      if (mid == null) continue
      if (mid !== id) return false
      found = true
    }
    if (row.link == null || row.link === '') continue
    const u = typeof row.link === 'string' && URL.parse(row.link)
    if (!u || u.origin !== 'https://y.qq.com' || u.username || u.password) return false
    const detail = /^\/n\/ryqq\/songDetail\/([a-z0-9]+)\/?$/i.exec(u.pathname)
      ?? /^\/n\/yqq\/song\/([a-z0-9]+)\.html$/i.exec(u.pathname)
    if (detail?.[1] !== id) return false
    found = true
  }
  return found
}

function sameRecording(source: Exclude<Recording['source'], 'QQ'>, id: string, info: Info) {
  switch (source) {
    case 'KG':
      return [info.hash, info.fileHash, info.file_hash].every(
        (v) => v == null || String(v).toLowerCase() === id.toLowerCase()
      )
    case 'FS': {
      const [type, key] = id.split('_')
      return (
        (info.songtype == null || info.songtype === type) &&
        [info.songid, info.songId].every((v) => v == null || String(v) === key)
      )
    }
    default:
      return [info.id, info.rid, info.songId].every(
        (v) => v == null || String(v).replace(/^MUSIC_/, '') === id
      )
  }
}

export function fiveSingUrls(data: Info, quality: MediaQuality) {
  const tiers =
    typeof quality === 'string' || quality >= 320000
      ? ['sq', 'hq', 'lq']
      : quality >= 192000
        ? ['hq', 'lq']
        : ['lq']
  return tiers.flatMap((tier) => [data[tier + 'url'], data[tier + 'url_backup']])
}

function candidates(source: Recording['source'], data: Info, quality: MediaQuality) {
  switch (source) {
    case 'FS': {
      return fiveSingUrls(data, quality)
    }
    case 'KG':
      if (Number(data.status) !== 1 || (data.priv_status != null && Number(data.priv_status) <= 0))
        return []
      return [data.url, data.backupUrl, data.backup_url, data.mp3Url, data.backupMp3Url].flat()
    case 'QQ':
      return [data.music_url]
    default:
      return [data.url]
  }
}

export function musicdlMedia(source: string, u: URL) {
  return (
    mediaHost(source, u) &&
    u.pathname !== '/' &&
    !u.hash &&
    !/\/(?:L(?:400|500)|trial|preview|audition|trylisten|clip)|\/n2\/73\/84\/3759149332\.mp3|\/song\/media\/outer\/url|\.(?:m3u8|mgg|qmc\w*|kgm|html?)$/i.test(
      u.pathname
    )
  )
}

// A dead service must not delay every subsequent track. The keyspace is the fixed set of API hosts.
const next = { play: new WeakMap<Local, number>(), download: new WeakMap<Local, number>() }
export async function* musicdlLinks(
  track: Local,
  quality: MediaQuality,
  purpose: Purpose,
  signal: AbortSignal,
  external: boolean,
  matched = false,
  report?: { fileChecksum?: string }
) {
  signal.throwIfAborted()
  const r = recording(track, external)
  if (!r) return
  // QQ has a single fallback. It can take several seconds even for a
  // successful reply. The player's and download manager's deadlines still win.
  const seen = new Set<string>()
  let count = 0
  if (purpose === 'download' && r.source === 'FS') {
    try {
      // Author permission and media resolution are two sequential requests.
      // A slow page must not consume the fresh address lookup's entire budget.
      const page = AbortSignal.any([signal, AbortSignal.timeout(5000)])
      if (!(await fiveSingDownload(r.id, page)) || page.aborted) return
    } catch {
      signal.throwIfAborted()
      return
    }
  }
  const budget = AbortSignal.any([signal, AbortSignal.timeout(r.source === 'QQ' ? 8000 : 3200)])
  const options = requests(r, quality, purpose)
  const cursor = next[purpose]
  const start = (cursor.get(track) || 0) % options.length
  let failedHost = ''
  for (let i = 0; i < options.length; i++) {
    const index = (start + i) % options.length
    const request = options[index]
    signal.throwIfAborted()
    // A matched candidate is short-lived and cannot resume on the next click.
    // Try its remaining addresses only if the shared time budget allows it.
    if (budget.aborted || (!matched && count >= 3)) return
    const host = new URL(request.url).host
    if (!resolverReady(host) || (request.afterMediaFailure && host !== failedHost))
      continue
    count++
    cursor.set(track, (index + 1) % options.length)
    let reply: Info
    try {
      reply = await read(
        request,
        AbortSignal.any([
          budget,
          AbortSignal.timeout(r.source === 'QQ' ? 8000 : request.mode === 'text' ? 3000 : 2200)
        ])
      )
    } catch (error) {
      signal.throwIfAborted()
      if (!budget.aborted) resolverFailed(host, error)
      // The single QQ reader owns the entire 8 s deadline. If the shared
      // timer fires first, count its timeout but never the caller's abort.
      else if (r.source === 'QQ' && budget.reason?.name === 'TimeoutError')
        resolverFailed(host, budget.reason)
      continue
    }
    signal.throwIfAborted()
    if (budget.aborted) return
    const data = reply.data != null ? obj(reply.data) : reply
    if (!matches(r, reply, track, purpose) || (data !== reply && !matches(r, data, track, purpose)))
      continue
    if (r.source === 'QQ' && !matchesQQ(r.id, reply, data)) continue
    // The KG request explicitly selects download mode. Generic playback-only
    // resolvers must confirm download availability in their own response.
    if (
      purpose === 'download' &&
      r.source !== 'KG' &&
      r.source !== 'FS' &&
      !explicitDownload(reply) &&
      !explicitDownload(data)
    )
      continue
    for (const raw of candidates(r.source, data, quality)) {
      if (typeof raw !== 'string' || !raw || raw.length > 8192) continue
      let url: string
      try {
        url = validatedUrl(raw)
      } catch {
        continue
      }
      if (seen.has(url) || !musicdlMedia(r.source, new URL(url))) continue
      seen.add(url)
      // Keep the winning endpoint first for future requests. If the caller
      // resumes after a broken CDN, advance instead of repeating that address.
      cursor.set(track, index)
      if (report) {
        delete report.fileChecksum
        if (
          r.source === 'KG' &&
          purpose === 'download' &&
          typeof data.hash === 'string' &&
          data.hash.toLowerCase() === r.id.toLowerCase()
        )
          report.fileChecksum = data.hash.toLowerCase()
      }
      yield url
      failedHost = host
      cursor.set(track, (index + 1) % options.length)
      signal.throwIfAborted()
      if (seen.size >= 3) return
    }
  }
}
