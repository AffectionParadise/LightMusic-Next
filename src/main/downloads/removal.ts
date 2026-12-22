import { checksum } from './transferPolicy'
import { trackChanged } from '../../core/queueTransfer'
import { lstat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { fileIdentity, pathKey } from '../library/fileIdentity'
import { shell } from 'electron'
import { active, type Job } from '../../shared/model'
import { acceptsJob, describeBytes, downloadName, extensions } from '../../shared/download'
import { isLyricFormat } from '../../shared/lyricFiles'
import type { Decision } from '../../shared/decision'
import type { Library } from '../library/library'
import { ask } from '../decision'
import { planLyricRemoval } from './lyricRemoval'

function validName(path: string, job: Job) {
  const ext = extname(path).slice(1).toLowerCase()
  return (
    !!downloadName(basename(path)) &&
    (job.kind === 'lyrics' ? isLyricFormat(ext) : extensions(job.kind).includes(ext)) &&
    (!job.format || ext === job.format)
  )
}

export async function verifiedSize(path: string, job: Job, checkModification = false) {
  if (!validName(path, job)) return
  const size = job.total || job.bytes
  const stat = await lstat(path).catch(() => undefined)
  if (!stat?.isFile() || !stat.size || (size && size !== stat.size)) return
  if (
    checkModification &&
    stat.mtimeMs > (job.verifiedAt ?? 0) &&
    (!job.digest || (await checksum(path).catch(() => undefined)) !== job.digest)
  )
    return
  return stat.size
}
type Source = Pick<Library, 's' | 'data' | 'published'>
async function inspect(file: string, job: Job) {
  const size = job.total || job.bytes
  if (!size || basename(file) !== job.fileName || !validName(file, job)) return
  const snapshot = await fileIdentity(file)
  if (!snapshot || snapshot.bytes !== size) return
  if (
    job.digest &&
    ((await checksum(snapshot.file)) !== job.digest ||
      (await fileIdentity(file))?.identity !== snapshot.identity)
  )
    return
  return snapshot
}

function protectedPaths(lib: Source, selected: Set<Job>) {
  const paths = new Set<string>()
  for (const j of lib.s.jobs) {
    const path = lib.published[j.id]
    if (!selected.has(j) && typeof path === 'string') paths.add(pathKey(path))
  }
  return paths
}

function currentFile(lib: Source) {
  const id = active(lib.s)?.id
  const path = id && lib.data[id]?.path
  return path && pathKey(path)
}

export async function removeDownloads(
  lib: Source,
  selected: Job[],
  forget: (records: Job[], recordsOnly?: boolean) => void
) {
  const en = lib.s.prefs.language === 'en'
  const tr = (cn: string, english: string) => (en ? english : cn)
  const wanted = new Set(selected)
  const shared = protectedPaths(lib, wanted)
  const records = selected.map((job) => ({
    job,
    path: lib.published[job.id],
    state: job.state,
    name: job.fileName,
    size: job.total || job.bytes,
    kind: job.kind,
    format: job.format
  }))
  type RecordItem = (typeof records)[number]
  type Target = NonNullable<Awaited<ReturnType<typeof inspect>>> & { records: RecordItem[] }
  const targets = new Map<string, Target>()
  const items: NonNullable<Decision['items']> = []
  const only: RecordItem[] = []
  let bytes = 0
  for (const row of records) {
    const { job, path, state } = row
    const target =
      state === '已完成' && typeof path === 'string'
        ? await inspect(path, job).catch(() => undefined)
        : undefined
    const key = target && pathKey(target.file)
    let reason: string | undefined
    if (!target || !key)
      reason =
        state !== '已完成'
          ? tr('没有已完成的文件', 'No completed file')
          : tr('文件未关联、已移动或已变化', 'File unlinked, moved or changed')
    else if ([key, pathKey(path)].includes(currentFile(lib) || ''))
      reason = tr('当前曲目，文件保留', 'Current track · file kept')
    else if (shared.has(key) || shared.has(pathKey(path)))
      reason = tr('其他记录正在使用，文件保留', 'Shared with another record · file kept')
    if (reason || !target || !key) only.push(row)
    else {
      const existing = targets.get(key)
      if (existing) existing.records.push(row)
      else {
        targets.set(key, { ...target, records: [row] })
        bytes += target.bytes
      }
    }
    items.push({
      title: job.title || job.fileName || job.id,
      detail: target?.file || path || job.fileName || job.previousName,
      badge: target ? describeBytes(target.bytes) : undefined,
      reason
    })
  }
  const companions = await planLyricRemoval(
    lib,
    Array.from(targets.values()).flatMap((target) => target.records.map((row) => row.job))
  )
  const count = selected.length
  const answer = await ask({
    kind: 'download',
    title: tr('移除下载记录？', count === 1 ? 'Remove download record?' : 'Remove download records?'),
    description: !targets.size
      ? tr(
          '将移除 ' + count + ' 条记录，磁盘上的文件会保留。',
          'Only the selected records will be removed. Files stay on disk.'
        )
      : only.length
        ? tr(
            '已选 ' + count + ' 条记录，其中 ' + only.length + ' 条只能移除记录。',
            count + ' selected. ' + only.length + ' can only be removed from the list.'
          )
        : tr(
            '已选 ' + count + ' 条记录，请核对下载文件。',
            count === 1
              ? 'Review the file before continuing.'
              : 'Review the files for ' + count + ' selected records.'
          ),
    items,
    files: { count: targets.size, bytes },
    lyrics: companions.lyrics,
    confirm: tr('移除记录', count === 1 ? 'Remove record' : 'Remove records')
  })
  if (answer === 'cancel') return ''
  const unchanged = ({ job, state, path, name, size, kind, format }: RecordItem) =>
    job.state === state &&
    acceptsJob(job, 'remove') &&
    lib.published[job.id] === path &&
    job.fileName === name &&
    (job.total || job.bytes) === size &&
    job.kind === kind &&
    job.format === format
  if (answer === 'confirm') {
    const remaining = new Set(lib.s.jobs)
    const done = records.filter((row) => remaining.has(row.job) && unchanged(row)).map((r) => r.job)
    forget(done, true)
    return done.length === count ? '' : tr('部分记录已变化，已保留', 'Changed records were kept')
  }
  const completed = only.filter(unchanged)
  const moved = new Set<string>()
  const affected = new Set<string>()
  for (const [key, target] of targets) {
    try {
      // Check again after the prompt and after every asynchronous file operation.
      const { path, job } = target.records[0]
      const now = await inspect(path, job)
      if (now?.identity !== target.identity) continue
      const protectedNow = protectedPaths(lib, wanted)
      const playing = currentFile(lib)
      if (
        protectedNow.has(key) ||
        playing === key ||
        !target.records.every(
          (r) =>
            unchanged(r) &&
            lib.s.jobs.includes(r.job) &&
            !protectedNow.has(pathKey(r.path)) &&
            playing !== pathKey(r.path)
        )
      )
        continue
      await shell.trashItem(target.file)
      moved.add(key)
      affected.add(key)
      for (const row of target.records) affected.add(pathKey(row.path))
      completed.push(...target.records.filter(unchanged))
    } catch {
      // Never fall back to unlink. Keep failed records so the user can retry.
    }
  }
  if (moved.size) {
    const missing = new Set<string>()
    for (const t of Object.values(lib.data)) {
      if (!t.path || !affected.has(pathKey(t.path))) continue
      t.missing = true
      if (lib.s.tracks[t.id]) lib.s.tracks[t.id].missing = true
      trackChanged(lib.s, t.id)
      missing.add(t.id)
    }
    const local = lib.s.lists.find((l) => l.id === 'local')
    if (local) local.ids = local.ids.filter((id) => !missing.has(id))
  }
  const lyricResult = await companions.trash(answer, affected)
  const remaining = new Set(lib.s.jobs)
  const done = completed.filter((row) => remaining.has(row.job) && unchanged(row)).map((r) => r.job)
  forget(done)
  const kept = count - done.length
  return (
    tr(
      '已移除 ' +
        done.length +
        ' 条记录，' +
        moved.size +
        ' 个文件已移到回收站' +
        (kept ? '，未处理的 ' + kept + ' 条记录已保留' : ''),
      'Removed ' +
        done.length +
        ' records, trashed ' +
        moved.size +
        ' files' +
        (kept ? ', kept ' + kept + ' unprocessed records' : '')
    ) + lyricResult
  )
}
