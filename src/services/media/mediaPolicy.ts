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
// 成功且无限制但缺少链接时可用其他地址服务，须与明确拒绝、录音不符和仅试听区分。
export class EmptyMediaLink extends NotAvailable {}
// 缺档只影响当前请求。拒绝、试听、录音不符和传输故障均不能据此尝试其他档位。
export function missingAudioLevel(error: unknown) {
  return error instanceof EmptyMediaLink ||
    (error instanceof Error && /^HTTP (404|410)$/.test(error.message))
}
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
  // 保留原元数据，包括试听、DRM 和其他限制。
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
// 部分接口把 false 写成字符串，非空试听对象仍须拦截。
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

// 处理下载标志前同时核验外层响应和所选歌曲，内层的试听或登录要求优先于文件缺失。
export function checkAudioAccess(purpose: Purpose, ...rows: Row[]) {
  for (const row of rows) {
    checkPreview(row)
    allowed(!hasPlaybackBlock(row))
    if (purpose === 'download')
      allowed(![row.needLogin, row.loginRequired, row.preview, row.is_pay, row.playAuth].some(hasTrialMarker))
  }
  if (purpose === 'download' && rows.some(deniesDownload)) throw new NotAvailable('audio-download')
}

// 仅在指定录音响应成功后调用。地址为空可用同版独立副本，格式异常仍须由来源按常规检查地址和主机。
export function checkAudioAddress(purpose: Purpose, value: unknown) {
  if (purpose === 'download' && (value == null || value === '' || (Array.isArray(value) && !value.length)))
    throw new NotAvailable('audio-download')
}

// 选择具体版本前先检查来源的完整响应。
export function checkVideoAccess(info: Row, purpose: Purpose) {
  if (purpose === 'download' && deniesDownload(info)) throw new NotAvailable('video-download')
  checkAccess(info, purpose)
  allowed(!Number(info.fee) && !Number(info.isPayPlay))
  allowed(!Number(info.is_pay) && !Number(info.pay_type) && !Number(info.is_free_part))
}

// 发起媒体请求前仅检查同一成功响应中的同级版本，单个版本的限制不能代表其他版本。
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
// 视频直链由各来源 HTTPS 接口返回。仅两个酷狗旧主机只提供 HTTP，严禁安全链接降级、重定向进入例外主机或将例外用于音频。
export function directVideoHost(source: string, u: URL) {
  if (u.port || u.username || u.password || u.hash) return false
  // GetMvUrls 可能返回此 MP4 CDN 的旧 HTTP 地址，HTTPS 提供同一文件，仅限视频。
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
  if (source === 'WM')
    return (
      u.origin === 'https://upload.wikimedia.org' &&
      !u.username && !u.password && !u.search && !u.hash &&
      /^\/wikipedia\/commons\/[\da-f]\/[\da-f]{2}\/[^/]+\.flac$/i.test(u.pathname) &&
      !/%(?:2f|5c|00)/i.test(u.pathname)
    )
  return (
    u.protocol === 'https:' &&
    !u.port &&
    !u.username &&
    !u.password &&
    Object.hasOwn(musicHosts, source) &&
    musicHosts[source].some((site) => u.hostname === site || u.hostname.endsWith('.' + site))
  )
}
// 仅使用当前版本返回的镜像，禁止重试试听或在此切换音质。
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
