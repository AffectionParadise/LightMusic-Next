import {
  allowed,
  checkLength,
  mirrors,
  checkAccess,
  checkVideoAccess,
  videoRendition,
  NotAvailable,
  EmptyMediaLink,
  validatedUrl,
  type Purpose
} from '../../media/mediaPolicy'
import { type PlaybackRequest } from '../contract'
import { type Local } from '../../../shared/model'
import { obj } from '../../media/remote'
import { type MediaQuality } from '../../../shared/quality'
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
  allowed(/^[a-f0-9]{32}$/i.test(hash))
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
      .filter((clip) => clip.downurl || clip.backupdownurl)
    return videoRendition(choices, purpose, (clip) => {
      const url = mirrors('KG', [clip.downurl, clip.backupdownurl].flat(), backups, true)
      confirmChecksum?.(clip.hash)
      return url
    })
  }
  let tracker = await kgTracker(hash, requested, signal).catch((error) => {
    signal.throwIfAborted()
    if (error instanceof Error && error.message === 'HTTP 429') kugouRetryAt.tracker = Date.now() + 60000
    if (error instanceof Error && /HTTP (401|403|429|451)/.test(error.message)) throw error
    return undefined
  })
  if (tracker) {
    checkKugouLimit('tracker', tracker)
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
      tracker = await kgTracker(hash, 128000, signal)
      checkKugouLimit('tracker', tracker)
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
      if (purpose === 'play' && String(tracker.hash).toLowerCase() === hash.toLowerCase())
        confirmRecording?.(Number(tracker.timeLength || tracker.time_length), tracker)
      confirmChecksum?.(tracker.hash)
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
    if (
      purpose === 'download' &&
      (Number(info.pay_for_download) || info.can_download === false || Number(info.can_download) === 0)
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
