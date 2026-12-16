import type { Track } from './model'
import { canComment } from './comments'
import { supportsSheets } from './sheets'
import { canDownload } from './download'

export function miniActions(t: Track | undefined) {
  return {
    info: !!t,
    mv: !!t && !t.video,
    comments: !!t && canComment(t),
    sheets: supportsSheets(t),
    download: canDownload(t),
    style: true
  }
}
