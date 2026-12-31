import { dialog } from 'electron'
import { lstat, readFile, writeFile, copyFile, unlink, rename } from 'node:fs/promises'
import { constants } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { z } from 'zod'
import { active, type Job } from '../../shared/model'
import { downloadName, extensions } from '../../shared/download'
import { fileIdentity, pathKey } from '../library/fileIdentity'
import { verifiedSize } from './removal'
import { checksum, readFormat } from './downloadInspection'
import { ask } from '../decision'
import type { Library } from '../library/library'
import type { WebContents } from 'electron'
import { coverImage, tagDownload } from './downloadTags'

const label = z.string().max(512)
const record = z.object({
  id: label.min(1),
  trackId: label.optional(),
  title: label,
  artist: label.optional(),
  album: label.optional(),
  kind: z.enum(['music', 'video', 'lyrics']).optional(),
  fileName: z.string().max(255).optional(),
  state: z.enum(['已完成', '已暂停', '已取消', '已跳过', '失败', '中断', '下载中', '等待中']),
  bytes: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  actualSource: label.optional(),
  actualQuality: label.optional(),
  originalSource: label.optional(),
  addedAt: z.number().int().nonnegative().max(8640000000000000).optional(),
  finishedAt: z.number().int().nonnegative().max(8640000000000000).optional(),
  digest: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional()
})
const archive = z.object({ version: z.literal(1), records: z.array(record).max(10000) })
// 只导出白名单字段。便携文件不得提供目录、签名媒体、凭据、歌词归属或执行任务的指令。
export function exportRecords(jobs: Job[]) {
  return {
    version: 1,
    records: jobs.map((j) => record.parse({ ...j, fileName: j.fileName || j.previousName }))
  }
}
export function importRecords(raw: unknown, lib: Pick<Library, 's' | 'data'>) {
  const { records } = archive.parse(raw)
  const known = new Set(lib.s.jobs.map((j) => j.id))
  const added: Job[] = []
  for (const row of records) {
    if (known.has(row.id) || !/^[-a-zA-Z0-9_:.]+$/.test(row.id) || row.id in Object.prototype) continue
    const trackId = row.trackId || row.id
    if (!/^[-a-zA-Z0-9_:.]+$/.test(trackId) || trackId in Object.prototype) continue
    const name = downloadName(row.fileName || '') || undefined
    if (row.fileName && !name) continue
    const format = name ? extname(name).slice(1).toLowerCase() : undefined
    if (format && !extensions(row.kind).includes(format)) continue
    const state = ['下载中', '等待中', '已暂停'].includes(row.state) ? '中断' : row.state
    added.push({ ...row, trackId, state, format, fileName: undefined, previousName: name })
    known.add(row.id)
  }
  return added
}

export async function recordsFile(lib: Library, mode: 'export' | 'import' | 'report', jobs: Job[]) {
  const tr = (a: string, b: string) => (lib.s.prefs.language === 'en' ? b : a)
  if (mode === 'import') {
    const pick = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'LightMusic', extensions: ['json'] }]
    })
    if (pick.canceled || !pick.filePaths[0]) return ''
    const path = pick.filePaths[0],
      info = await lstat(path)
    if (!info.isFile() || info.size > 16 * 1024 * 1024) throw Error('size')
    const rows = importRecords(JSON.parse(await readFile(path, 'utf8')), lib)
    if (!rows.length) return tr('没有可新增的记录', 'No new records')
    if (
      (await ask({
        kind: 'backup',
        title: tr('导入下载记录', 'Import download records'),
        description: tr(
          '仅导入记录，文件需重新关联，不自动启动任务。',
          'Records only. Relink files separately. Transfers stay stopped.'
        ),
        items: rows.map((j) => ({ title: j.title, detail: j.previousName })),
        confirm: tr('导入', 'Import')
      })) !== 'confirm'
    )
      return ''
    const now = new Set(lib.s.jobs.map((j) => j.id))
    const added = rows.filter((j) => !now.has(j.id))
    lib.s.jobs.unshift(...added)
    return tr('已导入 ', 'Imported ') + added.length
  }
  if (jobs.length > 10000) return tr('请每次最多选择 10000 项', 'Select up to 10,000 entries')
  const report = mode === 'report'
  const data = report
    ? {
        version: 1,
        failures: jobs
          .filter(
            (j) =>
              ['失败', '中断'].includes(j.state) ||
              j.issue ||
              j.tagWarning ||
              j.lyricWarning ||
              j.embeddedLyrics === false ||
              j.integrity === 'changed' ||
              j.integrity === 'missing'
          )
          .map((j) => ({
            state: j.state,
            source: j.actualSource,
            kind: j.kind,
            attempts: j.attempts,
            issue: j.issue,
            bytes: j.bytes,
            total: j.total,
            integrity: j.integrity,
            tagsMissing: j.tagWarning,
            lyricsMissing: j.lyricWarning,
            embeddedLyrics: j.embeddedLyrics,
            requested: j.requested,
            actual: j.actualQuality,
            reason: j.reason?.replace(/(?:https?:|[a-z]:[\\/]|\/)[^\s]+/gi, '…').slice(0, 140)
          }))
      }
    : exportRecords(jobs)
  const out = await dialog.showSaveDialog({
    defaultPath: report ? 'LightMusic-diagnostics.json' : 'LightMusic-downloads.json',
    filters: [{ name: 'JSON', extensions: ['json'] }]
  })
  if (out.canceled || !out.filePath) return ''
  if (extname(out.filePath).toLowerCase() !== '.json') throw Error('extension')
  await writeFile(out.filePath, JSON.stringify(data, null, 2), { flag: 'wx' })
  return tr('已导出', 'Exported')
}

export async function verifyFile(lib: Library, j: Job, full = true) {
  const path = lib.published[j.id]
  if (!path || basename(path) !== j.fileName) {
    j.integrity = 'missing'
    j.verifiedAt = Date.now()
    return false
  }
  const original = j.digest
  const measured = full ? { ...j } : undefined
  const before = await fileIdentity(path).catch(() => undefined)
  let result: Job['integrity'] = before ? 'changed' : 'missing'
  if (before && (await verifiedSize(path, j))) {
    if (!full && j.integrity === 'changed') return false
    const digest = full ? await checksum(path) : undefined
    if (measured && digest && (!original || digest === original)) {
      measured.digest = digest
      await readFormat(measured, path)
    }
    const after = await fileIdentity(path).catch(() => undefined)
    if (after?.identity === before.identity && (!digest || !j.digest || digest === j.digest)) {
      result = digest ? 'ok' : j.integrity === 'ok' ? 'ok' : 'unchecked'
    }
  }
  if (lib.published[j.id] !== path || !lib.s.jobs.includes(j)) return false
  // 摘要和格式都属于刚才读到的文件，等磁盘身份和任务关联同时复核通过再写回。
  if (j.digest !== original || j.fileName !== basename(path)) return false
  if (measured && result === 'ok') {
    const { digest, codec, sampleRate, bitDepth, channels, bitrate, actualQuality, duration } = measured
    Object.assign(j, { digest, codec, sampleRate, bitDepth, channels, bitrate, actualQuality, duration })
  }
  if (full || result === 'changed' || result === 'missing') {
    j.integrity = result
    j.verifiedAt = Date.now()
  }
  return result === 'ok' || result === 'unchecked'
}

export function flagDuplicates(jobs: Job[]) {
  const exact = new Map<string, Job>(),
    candidate = new Map<string, Job>()
  let count = 0
  for (const j of jobs) {
    delete j.duplicateOf
    if (j.state !== '已完成' || !j.fileName || j.integrity === 'changed' || j.integrity === 'missing')
      continue
    const key = JSON.stringify([
      j.kind,
      j.artist?.trim().toLowerCase(),
      j.title.trim().toLowerCase(),
      j.album,
      j.actualQuality,
      Math.round(j.duration || 0)
    ])
    const other =
      (j.digest && exact.get(j.digest)) || (j.duration && j.artist ? candidate.get(key) : undefined)
    if (other) {
      j.duplicateOf = other.id
      count++
    }
    if (j.digest) exact.set(j.digest, j)
    if (j.duration && j.artist) candidate.set(key, j)
  }
  return count
}

export async function repairFile(
  lib: Library,
  j: Job,
  op: 'repairCover' | 'repairTags' | 'saveCover',
  contents?: WebContents
) {
  const file = lib.published[j.id],
    track = lib.data[j.trackId || j.id]
  if (!track?.remote || !file || !(await verifyFile(lib, j))) return false
  const before = await fileIdentity(file)
  const safe = async () => {
    if (!before || lib.published[j.id] !== file || !lib.s.jobs.includes(j)) return false
    const playing = lib.data[active(lib.s)?.id || '']?.path
    if (playing && pathKey(playing) === pathKey(file)) return false
    if (
      lib.s.jobs.some(
        (other) =>
          other !== j && lib.published[other.id] && pathKey(lib.published[other.id]) === pathKey(file)
      )
    )
      return false
    return before.identity === (await fileIdentity(file))?.identity
  }
  const signal = AbortSignal.timeout(45000)
  if (op === 'saveCover') {
    const image = await coverImage(track, track, signal, contents)
    if (!image || !(await safe())) return false
    const bytes = Buffer.from(image.split(',')[1], 'base64')
    const target = file.slice(0, -extname(file).length) + '.cover.png'
    await writeFile(target, bytes, { flag: 'wx' })
    j.coverFile = { suffix: 'cover.png', bytes: bytes.length, sha256: await checksum(target) }
    return true
  }
  if (!(await safe()) || (await lstat(file)).nlink !== 1) return false
  const tmp = join(dirname(file), crypto.randomUUID() + '.part')
  await copyFile(file, tmp, constants.COPYFILE_EXCL)
  try {
    const size = await tagDownload(
      tmp,
      extname(file).toLowerCase(),
      track,
      signal,
      track,
      contents,
      op === 'repairCover' ? 'cover' : 'tags'
    )
    if (!size || !(await safe())) return false
    await rename(tmp, file)
    j.total = j.bytes = size
    if (op === 'repairTags') delete j.tagWarning
    j.digest = undefined
    return await verifyFile(lib, j)
  } finally {
    await unlink(tmp).catch(() => {})
  }
}
