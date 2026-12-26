import {
  videoCatalogueHint,
  hasPlaybackBlock,
  hasPreviewFlag,
  playbackRestricted,
  deniesDownload,
  offFlag,
  onFlag
} from '../../shared/access'
import { type Row } from '../catalogue/catalogue'
import { type Local } from '../../shared/model'

export type Purpose = 'play' | 'download'
export class NotAvailable extends Error {
  constructor(
    readonly detail:
      | 'region'
      | 'qq-address'
      | 'migu-member'
      | 'migu-login'
      | 'migu-segment'
      | 'yy-missing'
      | 'yy-quality'
      | 'video-address'
      | 'video-download'
      | 'nc-mv-play-only'
      | 'audio-download'
      | 'preview'
      | 'playlist'
      | 'protected'
      | 'podcast'
      | 'xm-player'
      | 'programme-access'
      | 'login'
      | 'unavailable' = 'unavailable',
    readonly vkeysCode?: number
  ) {
    super('来源未提供可用的完整媒体')
  }
}
// A successful, unrestricted reply with no link can use another URL service.
// Keep this distinct from explicit refusals, mismatches and preview-only replies.
export class EmptyMediaLink extends NotAvailable {}
export function allowed(ok: unknown): asserts ok {
  if (!ok) throw new NotAvailable()
}
export function checkCatalogue(t: Local, purpose: Purpose) {
  const meta = t.remote || {}
  if (!t.path && playbackRestricted(t)) checkPreview(meta)
  if (!t.video) {
    if (playbackRestricted(t) && !t.path) throw new NotAvailable()
    if (
      purpose === 'download' &&
      (t.noDownload || (t.source === 'XM' && meta.publicFeed && meta.podcastAttachment !== true))
    )
      throw new NotAvailable('audio-download')
    return
  }
  if (t.restricted && !t.path) throw new NotAvailable()
  if (purpose === 'download' && playbackRestricted(t)) throw new NotAvailable()
  const hint = purpose === 'play' && videoCatalogueHint(t)
  if (!hint) return checkAccess(meta, purpose)
  // Do not modify the original metadata. Preserve trial/DRM and unrelated restrictions.
  allowed(!meta.freeTrialInfo && !meta.trialInfo && !Number(meta.trial) && !Number(meta.previewOnly))
  const flags = { ...meta }
  delete flags[hint]
  checkAccess(flags, purpose)
}
export function checkAccess(info: Row, purpose: Purpose) {
  checkPreview(info)
  allowed(!hasPlaybackBlock(info))
  if (purpose === 'download' && deniesDownload(info)) throw new NotAvailable('audio-download')
}
// Some endpoints serialize false as a string. Non-empty trial objects still block.
export function hasTrialMarker(value: unknown) {
  return value != null && value !== '' && !offFlag(value)
}

export function checkPreview(row: Row) {
  if (
    hasPreviewFlag(row) ||
    [row.freeTrialInfo, row.trialInfo, row.trial_url, row.is_ugc_pay_preview].some(hasTrialMarker)
  )
    throw new NotAvailable('preview')
}

// Validate both the envelope and the selected song before handling download
// flags. A nested preview or login requirement takes priority over "no file".
export function checkAudioAccess(purpose: Purpose, ...rows: Row[]) {
  for (const row of rows) {
    checkPreview(row)
    allowed(!hasPlaybackBlock(row))
    if (purpose === 'download')
      allowed(![row.needLogin, row.loginRequired, row.preview, row.is_pay, row.playAuth].some(hasTrialMarker))
  }
  if (purpose === 'download' && rows.some(deniesDownload)) throw new NotAvailable('audio-download')
}

// Call only after a successful response for the requested recording. An
// empty address can use an independent copy of the same release. A malformed
// address still goes through the provider's normal URL and host checks.
export function checkAudioAddress(purpose: Purpose, value: unknown) {
  if (purpose === 'download' && (value == null || value === '' || (Array.isArray(value) && !value.length)))
    throw new NotAvailable('audio-download')
}

// Apply this to the provider's entire response before selecting individual renditions.
export function checkVideoAccess(info: Row, purpose: Purpose) {
  if (purpose === 'download' && deniesDownload(info)) throw new NotAvailable('video-download')
  checkAccess(info, purpose)
  allowed(!Number(info.fee) && !Number(info.isPayPlay))
  allowed(!Number(info.is_pay) && !Number(info.pay_type) && !Number(info.is_free_part))
}

// Only inspect siblings in the same successful response, before any media request.
// A restriction on one rendition does not describe the other renditions.
export function videoRendition(rows: Row[], purpose: Purpose, select: (row: Row) => string) {
  let failure: NotAvailable | undefined
  for (const row of rows) {
    try {
      checkVideoAccess(row, purpose)
      fullAccess(row, 'play')
      return select(row)
    } catch (error) {
      if (!(error instanceof NotAvailable)) throw error
      failure ??= error
    }
  }
  throw failure ?? new NotAvailable()
}
export function checkLength(song: Local, duration: unknown) {
  const seconds = Number(duration)
  if (seconds > 0 && song.duration > 0)
    allowed(seconds >= song.duration - Math.max(3, song.duration * 0.02))
}
export function checkMediaPath(u: URL) {
  if (/\/(?:trial|preview|audition|trylisten)(?:[./_-]|$)/i.test(u.pathname)) throw new NotAvailable('preview')
  allowed(!/\/clip(?:[./_-]|$)/i.test(u.pathname))
}
export function validatedUrl(raw: unknown) {
  allowed(typeof raw === 'string' && raw.length > 0)
  const value = raw.replace(/^\/\//, 'https://').replace(/^http:/, 'https:')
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
// Only mirrors returned for this exact rendition. Never retry a trial or change quality here.
export function mirrors(provider: string, raw: unknown[], backups: string[], video = false) {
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
export function fullAccess(data: Row, purpose: Purpose) {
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
      !deniesDownload(data) &&
        [data.canDownload, data.allowDownload, data.isDownload, data.can_download].some(onFlag)
    )
}
