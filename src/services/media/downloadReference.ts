import type { Local } from '../../shared/model'
import { sameRecordingCredits } from '../../core/match'
import { forum } from '../catalogue/forum'
import { musicDetail } from '../catalogue/kuwo'
import { checkAccess } from './mediaPolicy'
import { remoteTrack } from './remote'
import { picture } from '../../shared/picture'

// Some forum catalogues carry only a title and an artist. Resolve their
// explicit player ID again before a lookup, including after a paused job.
// The reference retains the post identity. Expose only verified catalogue
// fields for tagging, never the media link or an access decision.
export async function downloadReference(
  t: Local,
  signal: AbortSignal,
  onEmbedded?: (track: Local) => void
): Promise<Local> {
  signal.throwIfAborted()
  if (
    (t.source !== 'HF' && t.source !== 'GG') ||
    t.video ||
    t.path ||
    !t.remote ||
    !t.artist ||
    !t.title ||
    (t.album && t.duration > 0)
  )
    return t
  const budget = AbortSignal.any([signal, AbortSignal.timeout(4000)])
  try {
    const { direct, forbidDownload, player } = await forum(t, budget, true)
    budget.throwIfAborted()
    if (direct || forbidDownload || player?.source !== 'KW') return t
    const { response: reply, row } = await musicDetail(player.id, budget)
    budget.throwIfAborted()
    checkAccess(reply, 'download')
    checkAccess(row, 'download')
    const field = (v: unknown) => (typeof v === 'string' && v.length <= 512 ? v.trim() : '')
    const album = field(row.album)
    const duration = Number(row.duration)
    if (
      !album ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      duration > 86400 ||
      (t.duration > 0 && Math.abs(t.duration - duration) > 1)
    )
      return t
    const reference = { ...t, album: t.album || album, duration: t.duration || duration }
    const title = field(row.name)
    const artist = field(row.artist)
    if (!sameRecordingCredits(reference, { title, artist, album, duration })) return t
    if (onEmbedded) {
      const [track] = remoteTrack('KW', player.id, title, artist, album, duration)
      if (track?.remote) {
        track.remote.albumThumbUrl = picture(row.pic) || picture(row.albumpic) || picture(row.pic120)
        onEmbedded(track)
      }
    }
    return reference
  } catch {
    signal.throwIfAborted()
    return t
  }
}
