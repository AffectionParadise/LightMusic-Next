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
import { listener } from '../../integrations/sourceAccount'
import { kgTracker } from '../../media/mediaRequests'
import { get, type Row } from '../../catalogue/catalogue'

// The fallback and Java's tracker are separate services. A busy fallback
// should not suppress an otherwise valid tracker response for the next song.
const kugouRetryAt = { tracker: 0, fallback: 0 }
function checkKugouLimit(service: keyof typeof kugouRetryAt, info: Row) {
  if (Number(info.errcode) === 1002) {
    kugouRetryAt[service] = Date.now() + 60000
    throw Error('HTTP 429')
  }
}
// A purchase prompt without media ends this source's download. The download
// manager can still check an independently available copy of the same release.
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
    // A video ID, the MV catalogue hash and a resolution-specific file hash
    // are distinct. Resolve only a named, sized rendition after a fresh grant.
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
    // Some recordings have a separately available standard rendition. Ask
    // the same tracker for the original hash; never reuse a paid-tier URL.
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
    // A refusal belongs to this recording. Falling through to getSongInfo
    // would turn it into a service-wide rate-limit error for the whole queue.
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
    if (urls.length) {
      checkLength(song, tracker.timeLength || tracker.time_length)
      if (purpose === 'play' && String(tracker.hash).toLowerCase() === hash.toLowerCase())
        confirmRecording?.(Number(tracker.timeLength || tracker.time_length), tracker)
      confirmChecksum?.(tracker.hash)
      return mirrors('KG', urls, backups)
    }
  }
  if (listener('KG')) throw new NotAvailable(purpose === 'download' ? 'audio-download' : 'unavailable')
  if (Date.now() < kugouRetryAt.fallback) throw Error('HTTP 429')
  // playInfo has no download mode. The legacy tracker in musicdlLinks does.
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
