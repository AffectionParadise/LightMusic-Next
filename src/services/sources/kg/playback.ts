import {
  allowed,
  checkLength,
  mirrors,
  checkAccess,
  checkPreview,
  hasTrialMarker,
  checkVideoAccess,
  videoRendition,
  NotAvailable,
  EmptyMediaLink,
  validatedUrl,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { type Local } from '../../../shared/model'
import { deniesDownload, hasPlaybackBlock, offFlag, onFlag } from '../../../shared/access'
import { obj, rowsOf } from '../../media/remote'
import { kgCatalogue, kgClient } from '../../catalogue/kgCatalogue'
import { type MediaQuality } from '../../../shared/quality'
import { numeric, fileHash } from './records'
import { losslessTier } from './availability'
import { listener } from '../../integrations/sourceAccount'
import { kgTracker } from '../../media/mediaRequests'
import { get, type Row } from '../../catalogue/catalogue'

// 回退服务和 Java 跟踪服务相互独立，前者繁忙不能阻止下一首使用有效的跟踪结果。
const kugouRetryAt = { tracker: 0, fallback: 0 }
function checkKugouLimit(service: keyof typeof kugouRetryAt, info: Row) {
  if (Number(info.errcode) === 1002) {
    kugouRetryAt[service] = Date.now() + 60000
    throw Error('HTTP 429')
  }
}
// 出现购买提示且无媒体时停止从此源下载，下载管理器仍可检查同发行版独立可用的副本。
function purchaseOnly(info: Row, hash: string) {
  const steps = info.fail_process
  return (
    (info.status === 2 || info.status === '2') &&
    (info.priv_status === 0 || info.priv_status === '0') &&
    Array.isArray(steps) &&
    steps.length > 0 &&
    steps.every((step) => step === 'buy' || step === 'pkg') &&
    [info.errcode, info.error_code, info.err_code, info.needLogin, info.loginRequired, info.pay_type].every(
      (value) => value == null || offFlag(value)
    ) &&
    !hasPlaybackBlock(info) &&
    !info.trial_url &&
    !hasTrialMarker(info.freeTrialInfo) &&
    !hasTrialMarker(info.trialInfo) &&
    (info.hash == null || info.hash === '' || fileHash(info.hash).toLowerCase() === hash.toLowerCase()) &&
    (info.url == null || info.url === '' || (Array.isArray(info.url) && !info.url.length))
  )
}
async function videoGrant(hash: string, purpose: Purpose, signal: AbortSignal) {
  const { appid, clientver, mid } = kgClient()
  const data = await kgCatalogue(
    '/v1/get_video_privilege',
    signal,
    {},
    {
      appid,
      area_code: 1,
      behavior: purpose,
      clientver,
      dfid: '-',
      mid,
      resource: [{ hash, id: 0, name: '' }],
      token: '',
      userid: 0,
      vip: 0
    },
    'media.store.kugou.com'
  )
  const rows = rowsOf(data.list)
  const row = rows[0]
  if (
    rows.length !== 1 ||
    fileHash(row.hash).toLowerCase() !== hash.toLowerCase() ||
    !numeric(row.id) ||
    Number(row.status) !== 1 ||
    String(row._errno) !== '0' ||
    String(row.pay_type) !== '0'
  )
    throw new NotAvailable(purpose === 'download' ? 'video-download' : 'unavailable')
  checkVideoAccess(row, purpose)
}
export async function videoFile(hash: string, size: number, purpose: Purpose, signal: AbortSignal) {
  if (!fileHash(hash) || !(size > 0 && Number.isSafeInteger(size))) throw new NotAvailable()
  const d = await kgCatalogue(
    '/v2/interface/index',
    signal,
    {
      backupdomain: '1',
      cmd: '123',
      ext: 'mp4',
      ismp3: '0',
      hash,
      pid: '1',
      type: '1'
    },
    undefined,
    'trackermv.kugou.com'
  )
  const file = obj(d[hash.toLowerCase()])
  checkVideoAccess(file, purpose)
  allowed(Number(file.filesize) === size)
  return file
}
// 成功响应可能保留空的失败步骤列表。只要包含一项购买或其他处理要求，就不能选择该档。
function blockedTier(row: Row) {
  return [
    row.errcode, row.error_code, row.err_code, row.pay_type, row.is_free_part,
    row.is_pay, row.needLogin, row.loginRequired,
    Array.isArray(row.fail_process) ? row.fail_process.length : row.fail_process
  ].some(hasTrialMarker)
}

async function losslessVersion(
  release: { mix: string; album: string },
  hash: string,
  seconds: number,
  requested: 999000 | 'hires',
  purpose: Purpose,
  signal: AbortSignal,
  backups: string[]
) {
  const probe = AbortSignal.any([signal, AbortSignal.timeout(2400)])
  try {
    const target = await losslessTier(release, hash, seconds, requested === 'hires', purpose, probe)
    probe.throwIfAborted()
    if (!target || target.hash === hash.toLowerCase() || listener('KG')) return
    const candidate = await kgTracker(target.hash, target.quality, probe, release, purpose)
    probe.throwIfAborted()
    checkKugouLimit('tracker', candidate)
    checkAccess(candidate, purpose)
    const duration = Number(candidate.timeLength ?? candidate.time_length)
    const size = candidate.fileSize ?? candidate.filesize
    if (
      listener('KG') ||
      Number(candidate.status) !== 1 ||
      !(Number(candidate.priv_status) > 0) ||
      blockedTier(candidate) ||
      fileHash(candidate.hash).toLowerCase() !== target.hash ||
      !(Math.abs(duration - seconds) <= 2) ||
      (size != null && Number(size) !== target.bytes) ||
      !/^flac$/i.test(String(candidate.extName ?? candidate.extname))
    )
      return
    return { url: mirrors('KG', [candidate.url].flat(), backups), hash: target.hash }
  } catch {
    signal.throwIfAborted()
    // 高档没有独立授权时沿用已核验的原件，不向其他解析服务发送该版本哈希。
  }
}

async function kugou(
  song: Local,
  signal: AbortSignal,
  quality: number,
  purpose: Purpose,
  requested: MediaQuality,
  backups: string[],
  confirmRecording?: PlaybackRequest['confirmRecording'],
  confirmChecksum?: PlaybackRequest['confirmChecksum']
) {
  const enhanced = typeof requested === 'string'
  const hash = String(song.remote?.hash || song.remote?.id)
  allowed(!!fileHash(hash))
  if (!song.video && Date.now() < kugouRetryAt.tracker) throw Error('HTTP 429')
  const api = 'https://m.kugou.com/app/i/'
  if (song.video) {
    const info = await get(api + 'mv.php?cmd=100&ismp3=1&ext=mp4&hash=' + hash, signal)
    if (Number(info.errcode) === 1002) throw Error('HTTP 429')
    allowed(info.errcode == null || Number(info.errcode) === 0)
    checkVideoAccess(info, purpose)
    const mv = obj(info.mvdata)
    allowed(!info.play_limit_tips || info.play_limit_tips === '0')
    const levels = [
      ['rq', 1080],
      ['sq', 720],
      ['hd', 480],
      ['sd', 480],
      ['le', 0]
    ] as const
    const choices = levels
      .filter(([, size]) => size <= quality)
      .map(([name]) => obj(mv[name]))
      .filter(
        (clip) =>
          clip.downurl ||
          (Array.isArray(clip.backupdownurl) ? clip.backupdownurl.length : clip.backupdownurl)
      )
    // 视频 ID、MV 目录哈希和分辨率对应的文件哈希各不相同。新授权后只解析有名称和大小的版本。
    if (!choices.length) {
      const clips = levels
        .filter(([, size]) => size <= quality)
        .map(([name]) => obj(mv[name]))
        .filter((clip) => fileHash(clip.hash) && Number(clip.filesize) > 0)
      const selected = videoRendition(clips, purpose, (clip) => fileHash(clip.hash))
      const clip = clips.find((c) => c.hash === selected)!
      await videoGrant(hash, purpose, signal)
      const file = await videoFile(selected, Number(clip.filesize), purpose, signal)
      choices.push({ ...clip, downurl: file.downurl, backupdownurl: file.backupdownurl })
    } else if (
      listener('KG') ||
      (purpose === 'download' &&
        choices.some((clip) => !onFlag(clip.canDownload ?? clip.can_download) && !deniesDownload(clip)))
    )
      await videoGrant(hash, purpose, signal)
    return videoRendition(choices, purpose, (clip) => {
      const url = mirrors('KG', [clip.downurl, clip.backupdownurl].flat(), backups, true)
      confirmChecksum?.(clip.hash)
      return url
    })
  }
  const mix = numeric(song.remote?.kgMixId),
    album = numeric(song.remote?.releaseId)
  const release = mix && mix === String(song.remote?.id) && album ? { mix, album } : undefined
  const standard = typeof requested === 'number' && requested < 192000
  let standardOnly = false
  let tracker = await kgTracker(hash, requested, signal, release, purpose).catch((error) => {
    signal.throwIfAborted()
    if (listener('KG')) throw error
    if (error instanceof Error && error.message === 'HTTP 429') kugouRetryAt.tracker = Date.now() + 60000
    if (error instanceof Error && /restricted|HTTP (401|403|429|451)/.test(error.message)) throw error
    return undefined
  })
  if (tracker) {
    checkKugouLimit('tracker', tracker)
    checkPreview(tracker)
    allowed(
      ![401, 403, 405, 451, 20006, 20010].includes(
        Number(tracker.errcode || tracker.error_code || tracker.err_code)
      )
    )
    // 部分录音有独立开放的标准版，使用原哈希向同一跟踪服务查询，禁止复用付费档地址。
    if (
      quality >= 192000 &&
      Number(tracker.status) === 2 &&
      Number(tracker.priv_status) === 0 &&
      Array.isArray(tracker.fail_process) &&
      tracker.fail_process.includes('pkg') &&
      !tracker.trial_url &&
      !tracker.freeTrialInfo &&
      !tracker.trialInfo &&
      !Number(tracker.pay_type) &&
      !Number(tracker.is_free_part)
    ) {
      checkAccess(tracker, purpose)
      signal.throwIfAborted()
      standardOnly = true
      tracker = await kgTracker(hash, 128000, signal, release, purpose)
      checkKugouLimit('tracker', tracker)
      checkPreview(tracker)
      if (Number(tracker.status) === 2 || tracker.priv_status === 0 || tracker.priv_status === '0')
        throw new NotAvailable(purpose === 'download' ? 'audio-download' : 'unavailable')
      if (Number(tracker.status) !== 1 || !(Number(tracker.priv_status) > 0)) throw Error('schema tracker')
      allowed(!tracker.hash || String(tracker.hash).toLowerCase() === hash.toLowerCase())
      allowed(
        !tracker.freeTrialInfo &&
          !tracker.trialInfo &&
          Number(tracker.timeLength || tracker.time_length) > 0
      )
    }
    if (purpose === 'download' && purchaseOnly(tracker, hash)) throw new NotAvailable('audio-download')
    // 拒绝仅针对当前录音，继续调用 getSongInfo 会误判为整个队列的服务限流。
    allowed(
      Number(tracker.status) !== 2 && (tracker.priv_status == null || Number(tracker.priv_status) > 0)
    )
    checkAccess(tracker, purpose)
    allowed(!Number(tracker.pay_type) && !tracker.trial_url && !Number(tracker.is_free_part))
    allowed(!hasTrialMarker(tracker.trialInfo) && !hasTrialMarker(tracker.freeTrialInfo))
    if (tracker.url && (!Array.isArray(tracker.url) || tracker.url.length)) {
      allowed(Number(tracker.status) === 1 && !Number(tracker.errcode) && !Number(tracker.error_code))
      if (tracker.hash) {
        const returned = fileHash(tracker.hash).toLowerCase()
        const expected =
          requested === 'hires'
            ? song.remote?.hrHash
            : typeof requested === 'number' && requested >= 999000
              ? song.remote?.sqHash
              : !enhanced && quality >= 192000
                ? song.remote?.hqHash
                : undefined
        const acceptable = [
          hash,
          expected,
          quality >= 999000 ? song.remote?.hqHash : undefined,
          requested === 'hires' ? song.remote?.sqHash : undefined
        ]
        allowed(
          !!returned &&
            ((!standard && !fileHash(expected)) ||
              acceptable.some((h) => fileHash(h).toLowerCase() === returned))
        )
      }
    }
    const urls = Array.isArray(tracker.url)
      ? tracker.url
      : Number(tracker.status) === 1 && typeof tracker.url === 'string' && tracker.url
        ? [tracker.url]
        : []
    if (urls.length) checkLength(song, tracker.timeLength || tracker.time_length)
    // 跟踪可能给出同录音的 HQ 哈希，或确认了原录音却未分配地址。仍须单独核对目标档的权限。
    const delivered = fileHash(tracker.hash).toLowerCase()
    if (
      !standardOnly &&
      !listener('KG') &&
      release &&
      (requested === 999000 || requested === 'hires') &&
      delivered &&
      (delivered === hash.toLowerCase() || delivered === fileHash(song.remote?.hqHash).toLowerCase()) &&
      (!urls.length || /^(mp3|ogg|m4a|aac)$/i.test(String(tracker.extName ?? tracker.extname))) &&
      Number(tracker.status) === 1 &&
      Number(tracker.priv_status) > 0 &&
      !blockedTier(tracker) &&
      song.duration > 0 &&
      Math.abs(Number(tracker.timeLength ?? tracker.time_length) - song.duration) <= 2
    ) {
      const selected = await losslessVersion(release, hash, song.duration, requested, purpose, signal, backups)
      if (selected) {
        confirmChecksum?.(selected.hash)
        return selected.url
      }
    }
    if (urls.length) {
      if (purpose === 'play' && String(tracker.hash).toLowerCase() === hash.toLowerCase())
        confirmRecording?.(Number(tracker.timeLength || tracker.time_length), tracker)
      confirmChecksum?.(tracker.hash)
      return mirrors('KG', urls, backups)
    }
  }
  if (listener('KG')) throw new NotAvailable(purpose === 'download' ? 'audio-download' : 'unavailable')
  if (Date.now() < kugouRetryAt.fallback) throw Error('HTTP 429')
  // playInfo 无下载模式，musicdlLinks 的旧跟踪服务支持下载。
  if (purpose === 'download') {
    if (tracker && Number(tracker.status) === 0) throw new NotAvailable('audio-download')
    throw new EmptyMediaLink()
  }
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
    checkPreview(info)
    allowed(!hasTrialMarker(info.trialInfo) && !hasTrialMarker(info.freeTrialInfo))
    if (info.url) {
      allowed(Number(info.status) === 1 && !Number(info.errcode) && !Number(info.error_code))
      allowed(!info.hash || fileHash(info.hash).toLowerCase() === candidate.toLowerCase())
    }
    if (candidate === hash && Number(info.status) === 1 && !info.url) {
      checkAccess(info, purpose)
      allowed(
        !Number(info.pay_type) && !Number(info.is_trial) && !info.trial_url && !Number(info.is_free_part)
      )
      empty = true
    }
    if (
      Number(info.status) !== 1 ||
      !info.url ||
      Number(info.pay_type) ||
      Number(info.is_trial) ||
      info.trial_url ||
      Number(info.bitRate || 128) < 32
    )
      continue
    checkAccess(info, purpose)
    allowed(!Number(info.is_free_part))
    checkLength(song, info.timeLength)
    if (purpose === 'play' && String(info.hash).toLowerCase() === candidate.toLowerCase())
      confirmRecording?.(Number(info.timeLength), info)
    confirmChecksum?.(info.hash)
    return validatedUrl(info.url)
  }
  if (empty) throw new EmptyMediaLink()
  throw new NotAvailable()
}

export async function media({
  song,
  purpose,
  quality,
  requested,
  signal,
  backups,
  confirmRecording,
  confirmChecksum
}: PlaybackRequest) {
  return kugou(song, signal, quality, purpose, requested, backups, confirmRecording, confirmChecksum)
}
