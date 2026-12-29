import type { DownloadInfo, QueueRequest } from '../../shared/downloadCenter'
import type { Library } from '../library/library'
import { folderName } from './directoryDownload'
import { previewDownloads, type DirectoryBatch } from './downloadPreview'

type Batch = {
  ids: string[]
  paused: boolean
  options: DownloadInfo
}

// 预览返回到实际入队之间不再跨越异步边界，避免旧选项在下一次任务中生效。
export async function queueDownloads(
  lib: Library,
  c: QueueRequest,
  directory: DirectoryBatch | undefined,
  closed: () => boolean,
  commit: (batch: Batch) => void
) {
  if (closed()) return ''
  const tr = (zh: string, en: string) => lib.s.prefs.language === 'en' ? en : zh
  const lookup = (id: string) => directory?.tracks.get(id) ?? lib.data[id]
  const subfolder = directory?.separate && c.name ? folderName(c.name) : undefined
  let ids = [...new Set(c.ids)].filter((id) => lookup(id)?.remote && !(c.lyrics && lookup(id).video))
  if (!ids.length) return ''
  let paused = false
  if (c.preview || lib.s.prefs.downloadPreview) {
    const preview = await previewDownloads(lib, c, ids, subfolder, directory)
    if (closed()) return ''
    if (typeof preview === 'string') return preview
    const problem = preview.validate()
    if (problem) return problem
    ids = preview.ids
    paused = preview.paused
  }
  directory?.publish(ids)
  if (ids.some((id) => !lib.data[id]?.remote))
    return tr('曲目已更改，请重新确认', 'Tracks changed. Review and try again.')
  const album = lib.data[ids[0]].album
  const batch =
    ids.length > 1 || directory
      ? {
          batchId: crypto.randomUUID(),
          batchName:
            c.name ||
            (album && ids.every((id) => lib.data[id].album === album)
              ? album
              : tr('批量下载', 'Batch download'))
        }
      : {}
  commit({ ids, paused, options: { ...batch, subfolder, startAt: paused ? undefined : c.at } })
  return ''
}
