import type { Local } from '../../shared/model'
import { canAttemptPlayback } from '../../shared/sources'
import { checkCatalogue, NotAvailable } from '../../services/media/mediaPolicy'

// Filter only known catalogue exclusions. Stream access is still checked at
// playback time, independently of download rights and quality labels.
export function canQueueDirectorySong(track: Local, source: string) {
  if (track.source !== source || track.missing || !canAttemptPlayback(track)) return false
  try {
    checkCatalogue(track, 'play')
    return true
  } catch (error) {
    if (error instanceof NotAvailable) return false
    throw error
  }
}
