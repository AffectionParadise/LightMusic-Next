import { readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { describeBytes, extensions } from '../../shared/download'
import { inQueue, type QueueRequest } from '../../shared/downloadCenter'
import type { Local } from '../../shared/model'
import { qualityName } from '../../shared/quality'
import { ask } from '../decision'
import { pathKey } from '../library/fileIdentity'
import type { Library } from '../library/library'
import { checkFolder, folderPath } from './directoryDownload'
import { downloadStem } from './downloadFiles'
import { verifiedSize } from './removal'

export type DirectoryBatch = {
  separate: boolean
  skipped: number
  duplicates?: number
  missing?: number
  pending?: number
  partial?: boolean
  alternatives?: Set<string>
  tracks: Map<string, Local>
  publish: (ids: string[]) => void
}

// 目录操作可重复执行，其他文件夹的已有副本不能阻止下载到新位置。大列表须限制并行读写。
async function existingCopies(lib: Library, expected: Map<string, string>) {
  const files = lib.s.jobs.filter((j) => {
    const file = lib.published[j.id]
    const dir = expected.get(j.trackId || j.id)
    return (
      dir &&
      file &&
      j.kind !== 'lyrics' &&
      j.state === '已完成' &&
      j.digest &&
      j.integrity === 'ok' &&
      j.total > 0 &&
      pathKey(dirname(file)) === pathKey(dir)
    )
  })
  const found = new Set<string>()
  let index = 0
  await Promise.all(
    Array.from({ length: Math.min(files.length, 8) }, async () => {
      while (index < files.length) {
        const j = files[index++]
        const id = j.trackId || j.id
        const file = lib.published[j.id]
        if (found.has(id) || !file || pathKey(dirname(file)) !== pathKey(expected.get(id)!)) continue
        if ((await verifiedSize(file, j, true)) && lib.published[j.id] === file && j.integrity === 'ok')
          found.add(id)
      }
    })
  )
  return found
}

export async function previewDownloads(
  lib: Library,
  c: QueueRequest,
  ids: string[],
  subfolder?: string,
  directory?: DirectoryBatch
) {
  const p = { ...lib.s.prefs }
  const en = p.language === 'en'
  const tr = (zh: string, english: string) => (en ? english : zh)
  const lookup = (id: string) => directory?.tracks.get(id) ?? lib.data[id]
  const rootFor = (video?: boolean) => (video && lib.videoFolder) || lib.folder
  const occupied = () =>
    new Set(
      lib.s.jobs
        .filter((j) => (j.kind === 'lyrics') === !!c.lyrics && (inQueue(j) || j.busy))
        .map((j) => j.trackId || j.id)
    )
  const beforeQueue = occupied()
  const tracks = new Map(
    ids.map((id) => {
      const t = lookup(id)
      return [
        id,
        {
          video: !!t.video,
          source: t.source,
          remoteId: t.remote?.id,
          filename: downloadStem(p.downloadPattern, t),
          qualityType: t.qualityType,
          bytes: t.bytes,
          duration: t.duration
        }
      ]
    })
  )
  const destinations = new Set(ids.map((id) => rootFor(tracks.get(id)!.video)))
  const expected = new Map(ids.map((id) => [id, folderPath(rootFor(tracks.get(id)!.video), subfolder)]))
  const existing = new Map<string, Set<string>>()
  for (const root of destinations) {
    try {
      await checkFolder(root, subfolder, false)
    } catch {
      return tr('无法使用此文件夹，请检查下载目录', 'Cannot use this folder. Check the download directory.')
    }
    const dir = folderPath(root, subfolder)
    const names = await readdir(dir).catch(() => [])
    existing.set(dir, new Set(names.map(pathKey)))
  }
  let saved = 0
  if (directory) {
    const found = await existingCopies(lib, expected)
    ids = ids.filter((id) => !found.has(id))
    saved = found.size
    if (!ids.length) return tr('这些曲目已保存在目标目录中', 'These tracks are already in this folder')
  }
  const priorIds = new Set(
    lib.s.jobs
      .filter((j) => (j.kind === 'lyrics') === !!c.lyrics && j.state === '已完成')
      .map((j) => j.trackId || j.id)
  )
  const seen = new Set<string>()
  const items = ids.map((id) => {
    const t = tracks.get(id)!,
      video = t.video && !c.lyrics
    const folder = expected.get(id)!
    const quality = c.lyrics
      ? tr('仅歌词', 'Lyrics')
      : video
        ? p.mvDownloadQuality + 'p'
        : qualityName(p.downloadQuality, en)
    const filename = t.filename
    const bytes =
      t.bytes ||
      (!video && !c.lyrics && typeof p.downloadQuality === 'number' && p.downloadQuality < 999000
        ? Math.round((t.duration * p.downloadQuality) / 8)
        : 0)
    const prior = priorIds.has(id)
    const key = pathKey(join(folder, filename))
    const conflict =
      seen.has(key) ||
      extensions(c.lyrics ? 'lyrics' : video ? 'video' : 'music').some((ext) =>
        existing.get(folder)?.has(pathKey(filename + '.' + ext))
      )
    seen.add(key)
    const hint =
      t.qualityType != null && !video && !c.lyrics
        ? tr('目录最高档位 ', 'Catalogue tier ') + ['Hi-Res', 'SQ', 'HQ', 'MQ', 'LQ'][t.qualityType]
        : ''
    return {
      title: filename,
      detail: folder,
      badge: quality,
      reason: [
        t.source,
        directory?.alternatives?.has(id) && tr('需尝试换源', 'Needs an alternative'),
        hint,
        conflict && tr('可能同名', 'Potential conflict'),
        bytes && !c.lyrics ? '≈ ' + describeBytes(bytes) : tr('大小待确认', 'Size unknown'),
        prior ? tr('已有下载记录', 'Previously downloaded') : ''
      ]
        .filter(Boolean)
        .join(' · ')
    }
  })
  const policy =
    p.duplicate === 'rename'
      ? tr('自动改名', 'rename')
      : p.duplicate === 'skip'
        ? tr('跳过', 'skip')
        : tr('逐项询问', 'ask')
  const alternativeCount = directory?.alternatives?.size
    ? ids.filter((id) => directory.alternatives!.has(id)).length
    : 0
  const reply = await ask({
    kind: 'audio',
    title:
      (directory?.partial
        ? tr('仅下载可见部分', 'Review partial directory')
        : tr('确认下载', 'Review downloads')) +
      ' · ' +
      ids.length,
    description:
      (directory?.partial
        ? tr(
            '来源仅返回部分内容，本次只加入下列项目。\n',
            'The source returned part of this directory. Only the listed items will be queued.\n'
          )
        : '') +
      (directory ? [...existing.keys()].join(' · ') + '\n' : '') +
      (saved ? tr('已保存在目标目录 · ', 'Already in this folder · ') + saved + '\n' : '') +
      (directory?.duplicates
        ? tr('已合并重复曲目 · ', 'Duplicate tracks merged · ') + directory.duplicates + '\n'
        : '') +
      (directory?.missing
        ? tr('目录缺失或未提供 · ', 'Missing from directory · ') + directory.missing + '\n'
        : '') +
      (directory?.skipped
        ? tr('不可下载或本地项目 · ', 'Unavailable or local · ') + directory.skipped + '\n'
        : '') +
      (directory?.pending ? tr('已在下载队列 · ', 'Already queued · ') + directory.pending + '\n' : '') +
      (alternativeCount
        ? tr('需尝试换源，可能无法下载 · ', 'Needs an alternative, availability uncertain · ') +
          alternativeCount +
          '\n'
        : '') +
      tr('同名文件将按设置处理，当前为', 'Name conflicts · ') +
      policy +
      tr('。实际格式、大小和音质以音源返回为准。', ' · Size and quality depend on the delivered file.'),
    items,
    confirm: tr('加入队列', 'Queue'),
    alternate: tr('先加入并暂停', 'Queue paused')
  })
  if (reply !== 'confirm' && reply !== 'alternate') return ''

  // 在调用方实际入队的同一轮执行，避免等待确认或读取磁盘期间曲目、路径及质量静默改变。
  const validate = () => {
    const current = lib.s.prefs
    const stale = tr(
      '下载队列或设置已更改，请重新确认',
      'Downloads or settings changed. Review and try again.'
    )
    if (!c.lyrics && current.embedDownloadCover !== p.embedDownloadCover) return stale
    if (current.duplicate !== p.duplicate || current.downloadPattern !== p.downloadPattern) return stale
    for (const id of ids) {
      const t = lookup(id)
      const before = tracks.get(id)!
      if (
        !t?.remote ||
        t.remote.id !== before.remoteId ||
        t.source !== before.source ||
        !!t.video !== before.video ||
        downloadStem(current.downloadPattern, t) !== before.filename
      )
        return stale
      if (expected.get(id) !== folderPath(rootFor(t.video), subfolder))
        return tr('下载路径已更改，请重新确认', 'Download location changed. Review and try again.')
      if (
        !c.lyrics &&
        (t.video
          ? current.mvDownloadQuality !== p.mvDownloadQuality
          : current.downloadQuality !== p.downloadQuality)
      )
        return stale
    }
    if (alternativeCount && !current.downloadSwitch) return stale
    const afterQueue = occupied()
    // 目录预览已提前排除排队中的项目，普通预览仅阻止确认期间改变的批次。
    if (ids.some((id) => (directory ? afterQueue.has(id) : beforeQueue.has(id) !== afterQueue.has(id))))
      return stale
  }
  return { ids, paused: reply === 'alternate', validate }
}
