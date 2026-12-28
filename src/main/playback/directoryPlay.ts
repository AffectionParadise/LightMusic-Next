import type { Local } from '../../shared/model'
import { canAttemptPlayback } from '../../shared/sources'
import { checkCatalogue, NotAvailable } from '../../services/media/mediaPolicy'

// 仅过滤明确排除的目录项。播放时仍独立检查取流资格，不依赖下载权限及音质标签。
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
