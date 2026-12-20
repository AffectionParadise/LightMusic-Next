import { allowed, checkCatalogue, NotAvailable, type Purpose } from './mediaPolicy'
import { sourceAdapter } from '../sources/registry'
import type { PlaybackRequest } from '../sources/contract'
import { type MediaQuality } from '../../shared/quality'
import { type Local } from '../../shared/model'

export * from './mediaPolicy'
export { miguInfo } from '../catalogue/miguInfo'
export async function resolveMedia(
  song: Local,
  signal: AbortSignal,
  requested: MediaQuality,
  purpose: Purpose,
  backups: string[] = [],
  confirmRecording?: PlaybackRequest['confirmRecording'],
  confirmChecksum?: PlaybackRequest['confirmChecksum']
) {
  checkCatalogue(song, purpose)
  const enhanced = typeof requested === 'string'
  const quality = enhanced ? 999000 : requested
  const id = String(song.remote?.id || (song.source === 'QQ' && !song.video ? song.remote?.songId || '' : ''))
  allowed(/^[a-z0-9_-]{1,120}$/i.test(id))

  const resolve = sourceAdapter(song.source)?.media
  if (!resolve) throw new NotAvailable()
  return resolve({
    song,
    id,
    signal,
    requested,
    quality,
    enhanced,
    purpose,
    backups,
    confirmRecording,
    confirmChecksum
  })
}
