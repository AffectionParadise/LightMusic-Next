import type { Local } from '../../shared/model'
import {
  deniesDownload,
  hasPlaybackBlock,
  kuwoDownloadMask,
  offFlag,
  onFlag,
  playbackRestricted
} from '../../shared/access'
import { querySource } from '../providers'

// A saved price mask can outlive the catalogue entry. Refresh just the tier
// decision, with the same station, recording and release, never a playback URL.
export async function currentDownload(t: Local, signal: AbortSignal, lookup = querySource): Promise<Local> {
  const r = t.remote
  if (
    !r ||
    !t.source ||
    !['KW', 'QQ'].includes(t.source) ||
    t.path ||
    t.video ||
    t.noDownload ||
    t.restricted ||
    t.suggestion ||
    r.suggestion ||
    t.programId ||
    !r.id ||
    !t.title ||
    !t.artist ||
    !(t.duration > 0) ||
    playbackRestricted(t) ||
    hasPlaybackBlock(r) ||
    r.freeTrialInfo ||
    r.trialInfo ||
    deniesDownload({ ...r, payDown: undefined }) ||
    (!Number(r.payDown) && !(t.source === 'KW' && offFlag(r.download))) ||
    kuwoDownloadMask(t)
  )
    return t
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2800)])
  const hits = await lookup(t.source, (t.title + ' ' + t.artist).slice(0, 180), 1, budget).catch(() => [])
  signal.throwIfAborted()
  const hit = hits.find((h) => h.source === t.source && String(h.remote?.id) === String(r.id))
  const fresh = hit?.remote
  if (
    budget.aborted ||
    !hit ||
    !fresh ||
    fresh.suggestion ||
    fresh.catalogueMatch ||
    playbackRestricted(hit) ||
    hasPlaybackBlock(fresh) ||
    fresh.freeTrialInfo ||
    fresh.trialInfo ||
    !hit.duration ||
    Math.abs(t.duration - hit.duration) > 1 ||
    (r.releaseId && String(r.releaseId) !== '0' && String(r.releaseId) !== String(fresh.releaseId))
  )
    return t
  if (t.source === 'KW') {
    if (!onFlag(fresh.download) || !kuwoDownloadMask(hit)) return t
  } else if (fresh.publicDownloadMid !== r.id || fresh.payDown !== 0) return t
  if (deniesDownload({ ...fresh, payDown: undefined })) return t
  return { ...t, remote: { ...r, payDown: fresh.payDown, download: fresh.download } }
}
