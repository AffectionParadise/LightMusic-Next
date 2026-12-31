import { basename, extname } from 'node:path'
import { type WebContents } from 'electron'
import { lyrics } from '../../services/online'
import { type CenterRequest } from '../../shared/downloadCenter'
import type { Job } from '../../shared/model'
import { ask } from '../decision'
import type { Library } from '../library/library'
import { optionalAsset } from './downloadBody'
import { publishLyrics } from './downloadLyrics'
import { flagDuplicates, repairFile, verifyFile } from './downloadRecords'
import { deliveredLevel } from '../../shared/quality'
import { applyMeasuredRate } from './downloadInspection'
import { verifiedSize } from './removal'

// 调度器保留并发与取消状态。等待确认后重新检查任务归属，再逐个占用文件。
export async function maintainDownloads(
  lib: Library,
  op: CenterRequest['operation'],
  jobs: Job[],
  actions: {
    skip: (job: Job) => boolean
    refresh: () => void
    coverWindow?: () => WebContents | undefined
  }
) {
  const tr = (zh: string, en: string) => lib.s.prefs.language === 'en' ? en : zh
  if (op === 'details') {
    const j = jobs[0],
      path = lib.published[j.id]
    if (!path) return ''
    await ask({
      kind: 'audio',
      title: j.title,
      description: tr('文件位置', 'File locations'),
      items: [
        path,
        ...[...(j.lyricFiles || []), ...(j.coverFile ? [j.coverFile] : [])].map(
          (r) => path.slice(0, -extname(path).length) + '.' + r.suffix
        )
      ].map((file) => ({ title: basename(file), detail: file }))
    })
    return ''
  }
  if (op === 'repairCover' || op === 'repairTags') {
    if (
      (await ask({
        kind: 'edit',
        title:
          op === 'repairCover'
            ? tr('更新内嵌封面？', 'Update embedded artwork?')
            : tr('重新写入标签？', 'Rewrite tags?'),
        description: tr(
          '用歌曲信息更新本地文件。跳过播放中、共享和已变化的文件。',
          'Update files using track information. Playing, shared and changed files are skipped.'
        ),
        items: jobs.map((j) => ({ title: j.title, detail: j.fileName })),
        confirm: tr('更新', 'Update')
      })) !== 'confirm'
    )
      return ''
  }
  let n = 0
  for (const j of jobs) {
    if (actions.skip(j) || !lib.s.jobs.includes(j) || j.busy) continue
    j.busy = true
    if (j === jobs[0] || jobs.length < 10) actions.refresh()
    try {
      if (op === 'verify' || op === 'duplicates') {
        if (await verifyFile(lib, j)) n++
      } else if (op === 'repairLyrics') {
        const track = lib.data[j.trackId || j.id],
          file = lib.published[j.id]
        if (!track?.remote || !file || !(await verifyFile(lib, j))) continue
        const signal = AbortSignal.timeout(15000)
        const source = await optionalAsset(signal, 15000, (s) => lyrics(track, s))
        if (!source || !(await verifiedSize(file, j)) || lib.published[j.id] !== file) continue
        const before = new Set(j.lyricFiles),
          stem = file.slice(0, -extname(file).length)
        await publishLyrics(j, stem, source, lib.s.prefs, signal, 'repair')
        if (j.lyricFiles?.some((receipt) => !before.has(receipt))) {
          delete j.lyricWarning
          n++
        }
      } else if (op === 'repairTags' || op === 'repairCover' || op === 'saveCover') {
        if (await repairFile(lib, j, op, actions.coverWindow?.())) n++
      }
    } catch {
      if (op === 'verify' || op === 'duplicates') j.integrity = 'changed'
    } finally {
      delete j.busy
    }
  }
  if (op === 'duplicates')
    return tr('可能重复的文件 ', 'Possible duplicates ') + flagDuplicates(jobs)
  return tr('成功处理 ', 'Processed ') + n + ' / ' + jobs.length
}

// 仅在现有档位不足以判断升级资格时读盘。上一条任务的等待期间，后续记录可能被移除。
export async function inspectUpgradeQuality(lib: Library, jobs: Job[], skip: (j: Job) => boolean) {
  for (const j of jobs) {
    if (deliveredLevel(j.actualQuality) || j.busy || skip(j)) continue
    applyMeasuredRate(j)
    if (!deliveredLevel(j.actualQuality) && lib.published[j.id]) {
      j.busy = true
      try {
        await verifyFile(lib, j)
      } catch {
        j.integrity = 'changed'
      } finally {
        delete j.busy
      }
    }
  }
}
