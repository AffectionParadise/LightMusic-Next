import type { Local } from '../../shared/model'
import { playbackRestricted } from '../../shared/access'

// 仅可复用同一录音近期核验的完整文件，论坛嵌入项须先重新绑定，目录标志不足以证明匹配。
export function sameDownloadFile(track: Local, proof?: { source: string; id: string; seconds: number }) {
  return !!(
    proof &&
    // 这些来源即使字节相同也需要单独的下载授权。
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
