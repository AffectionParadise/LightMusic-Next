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

function recording(t: Local, purpose: Purpose, external: boolean): Recording | undefined {
  const meta = t.remote
  if (
    !meta ||
    t.video ||
    t.path ||
    playbackRestricted(t) ||
    blocked(meta) ||
    meta.suggestion ||
    meta.programId
  )
    return
  const source = t.source
  if (source !== 'KG' && source !== 'FS' && !external) return
  if (purpose === 'play') checkAccess(meta, purpose)
  const id = String(meta.id || '')
  if (source !== 'KW' && Number(meta.payPlay)) return
  if (source === 'KG') {
    const hash = String(meta.hash || id)
    if (/^[a-f0-9]{32}$/i.test(hash)) return { source, id: hash }
  }
  if (source === 'FS' && /^(?:yc|fc|bz)_\d{1,22}$/.test(id)) return { source, id }
  if (source === 'QQ' && /^[A-Za-z0-9]{1,64}$/.test(id)) return { source, id }
  if ((source === 'NC' || source === 'KW') && /^[1-9]\d{0,21}$/.test(id)) return { source, id }
}

// A playable URL is not a download grant. In particular, saved tracks with
// only an ID cannot borrow permissions from a previous playback or another song.
async function downloadAllowed(
  meta: Info,
  { source, id }: Recording,
  quality: MediaQuality,
  signal: AbortSignal
) {
  checkAccess(meta, 'download')
  const flags = [meta.canDownload, meta.allowDownload, meta.can_download, meta.download, meta.isDownload]
  if (Number(meta.payDown) || flags.some((v) => v != null)) return explicitDownload(meta)
  switch (source) {
    case 'NC':
      return (
        Array.isArray(meta.downloadRates) &&
        typeof quality === 'number' &&
        meta.downloadRates.includes(quality === 192000 ? 320000 : quality)
      )
    case 'QQ':
      return meta.publicDownloadMid === id && meta.payDown === 0 && meta.payPlay === 0
    case 'KG':
      return meta.publicHash === id && meta.privilege === 0
    case 'FS': {
      if (meta.downloadPage !== true) return false
      // The download button can exist even if the author has disabled it.
      const [kind, key] = id.split('_')
      const page = await body('https://5sing.kugou.com/' + kind + '/' + key + '.html', signal)
      return /<em>\s*下载设置[：:]\s*<\/em>\s*免费下载\s*<\/li>/i.test(page)
    }
    default:
      return false
  }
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
  if (source === 'QQ' && typeof info.link === 'string') {
    const mid = URL.parse(info.link)?.pathname.match(/\/songDetail\/([a-z0-9]+)/i)?.[1]
    if (mid && mid !== id) return false
  }
  if (info.status != null && ![0, 1, 200].includes(Number(info.status))) return false
  if (!sameRecording(source, id, info)) return false
  const duration = String(info.duration ?? info.timeLength ?? info.song_play_time ?? '')
  const clock = /^(\d+)(?:分|:)(\d+)秒?$/.exec(duration)
  const length = clock ? Number(clock[1]) * 60 + Number(clock[2]) : Number(duration)
  const seconds = length >= 10000 ? length / 1000 : length
  return !(t.duration > 0 && seconds > 0 && Math.abs(t.duration - seconds) > Math.max(4, t.duration * 0.03))
}

function sameRecording(source: Recording['source'], id: string, info: Info) {
  const equals = (v: unknown) => v == null || String(v) === id
  switch (source) {
    case 'QQ':
      return [info.mid, info.songmid, info.song_mid].every(equals)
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
const cooldown = new Map<string, number>()
export async function* musicdlLinks(
  track: Local,
  quality: MediaQuality,
  purpose: Purpose,
  signal: AbortSignal,
  external: boolean,
  matched = false
) {
  signal.throwIfAborted()
  const r = recording(track, purpose, external)
  if (!r) return
  // Kuwo's four digits describe individual quality tiers. Avoid requesting a flagged tier.
  if (r.source === 'KW') {
    const mask = String(track.remote?.payPlay || '0000')
    if (!/^[01]{3}0$/.test(mask)) return
    if ((typeof quality === 'string' || quality >= 999000) && mask[1] === '1') quality = 320000
    if ((quality === 320000 || quality === 192000) && mask[2] === '1') quality = 128000
  }
  // QQ has a single fallback. It can take several seconds even for a
  // successful reply. The player's and download manager's deadlines still win.
  const budget = AbortSignal.any([signal, AbortSignal.timeout(r.source === 'QQ' ? 8000 : 3200)])
  const seen = new Set<string>()
  let count = 0
  if (purpose === 'download') {
    try {
      if (!(await downloadAllowed(track.remote!, r, quality, budget))) return
    } catch {
      signal.throwIfAborted()
      return
    }
  }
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
    if ((cooldown.get(host) || 0) > Date.now() || (request.afterMediaFailure && host !== failedHost))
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
      if (
        !budget.aborted &&
        error instanceof Error &&
        (error.name === 'TypeError' || /^HTTP (429|5\d\d)$/.test(error.message))
      )
        cooldown.set(host, Date.now() + 60000)
      continue
    }
    signal.throwIfAborted()
    if (budget.aborted) return
    const data = reply.data != null ? obj(reply.data) : reply
    if (!matches(r, reply, track, purpose) || (data !== reply && !matches(r, data, track, purpose)))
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
      yield url
      failedHost = host
      cursor.set(track, (index + 1) % options.length)
      signal.throwIfAborted()
      if (seen.size >= 3) return
    }
  }
}
