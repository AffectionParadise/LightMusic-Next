import type { Local } from '../../shared/model'
import { sameRecordingCredits } from '../../core/match'
import { qqReference } from '../catalogue/qqTracks'
import { forum } from '../catalogue/forum'
import { musicDetail } from '../catalogue/kuwo'
import { checkAccess } from './mediaPolicy'
import { remoteTrack } from './remote'
import { picture } from '../../shared/picture'

// 部分论坛目录仅有标题和艺人，查询前须重新确认播放器 ID，暂停恢复后也一样。引用保留帖子身份，仅暴露已验证的标签元数据，排除媒体链接及权限结论。
export async function downloadReference(
  t: Local,
  signal: AbortSignal,
  onEmbedded?: (track: Local) => void
): Promise<Local> {
  signal.throwIfAborted()
  if (t.source === 'QQ') return qqReference(t, signal)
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
