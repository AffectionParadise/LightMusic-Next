import type { Local } from '../../shared/model'
import { playbackRestricted } from '../../shared/access'

// Only reuse a recent, verified full file for the very same recording. Forum
// embeds are rebound before this check. A catalogue flag cannot prove a match.
export function sameDownloadFile(track: Local, proof?: { source: string; id: string; seconds: number }) {
  return !!(
    proof &&
    // These sources require a separate download grant even for identical bytes.
    track.source !== 'KG' &&
    track.source !== 'QQ' &&
    !track.video &&
    !track.path &&
    !track.noDownload &&
    !track.suggestion &&
    !track.remote?.suggestion &&
    !playbackRestricted(track) &&
    proof.source === track.source &&
    proof.id === String(track.remote?.id) &&
    (!track.duration || Math.abs(proof.seconds - track.duration) <= 3)
  )
}
