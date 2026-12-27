import { createHash } from 'node:crypto'
import type { Local } from '../../shared/model'
import type { ImportNotesReport } from '../../shared/home'
import { foliaFile, markKey, maxSongs, progressMark, readFoliaNotes } from './foliaNotes'
import type { Mark } from '../../shared/playbackTools'
import { z } from 'zod'

const schema = z.object({
  format: z.literal('LightMusic-Progress-1'),
  records: z
    .array(
      z.object({
        key: z.string().regex(/^[a-f0-9]{64}$/),
        position: z.number().min(0).max(604800).optional(),
        marks: z.array(progressMark).max(1032)
      })
    )
    .max(maxSongs)
})
export const notesSizeLimit = 4 * 1024 * 1024
function bounded(data: string) {
  if (Buffer.byteLength(data) > notesSizeLimit) throw Error('Too many bookmarks')
  return data
}
function matchingKey(t: Local) {
  const id = t.path ? t.fingerprint?.sample : t.source && t.remote?.id ? String(t.remote.id) : ''
  if (!id) return ''
  return createHash('sha256')
    .update(JSON.stringify([t.source || 'file', id, !!t.video]))
    .digest('hex')
}
export function exportNotes(library: Local[]) {
  const records = library.flatMap((t) => {
    const key = matchingKey(t),
      n = t.playbackNotes
    if (!key || !n || (!n.position && !n.marks?.length)) return []
    return [{ key, position: n.position, marks: n.marks || [] }]
  })
  if (records.length > maxSongs) throw Error('Too many bookmarks')
  return bounded(JSON.stringify(schema.parse({ format: 'LightMusic-Progress-1', records })))
}
export function exportFoliaNotes(library: Local[]) {
  const { file, skipped } = foliaFile(library)
  if (file.songs.length > maxSongs) throw Error('Too many bookmarks')
  return { data: bounded(JSON.stringify(file)), skipped, count: file.songs.length }
}
function localRecords(value: unknown, library: Local[]) {
  const source = schema.parse(value)
  const map = new Map<string, Local | null>()
  for (const item of library) {
    const key = matchingKey(item)
    if (key) map.set(key, map.has(key) ? null : item)
  }
  // Group repeated records once. Do not rebuild a potentially large set of
  // existing bookmarks for every copy of the same fingerprint in a file.
  const records = new Map<string, (typeof source.records)[number]>()
  for (const row of source.records) {
    const prior = records.get(row.key)
    if (prior) {
      prior.marks.push(...row.marks)
      prior.position ??= row.position
    } else records.set(row.key, row)
  }
  return Array.from(records.values(), record => ({ ...record, item: map.get(record.key) }))
}
export function compareNotes(data: string, library: Local[], report: ImportNotesReport = {
  folia: false, names: [], unmatched: 0, skipped: 0
}) {
  const value = JSON.parse(bounded(data).replace(/^\uFEFF/, ''))
  const records = value?.format === 'folia-song-notes' || value?.format === 'music-notes'
    ? readFoliaNotes(value, library, report)
    : localRecords(value, library)
  const result = new Map<string, { item: Local; marks: Mark[]; position?: number; before: string }>()
  for (const { key, marks, position, item } of records) {
    if (!item) {
      report.unmatched++
      continue
    }
    const n = item.playbackNotes
    const combined = (n?.marks || []).slice()
    const seen = new Set(combined.map(markKey))
    let tags = combined.filter(m => m.moment?.kind === 'tag').length
    for (const m of marks) {
      const identity = markKey(m)
      if (seen.has(identity)) continue
      const tag = m.moment?.kind === 'tag'
      if ((tag ? tags >= 32 : combined.length - tags >= 1000) || (item.duration && m.time > item.duration)) {
        report.skipped++
        continue
      }
      if (tag) tags++
      combined.push(m)
      seen.add(identity)
    }
    // A seek can quantize the decoded position. Keep the current playhead for sub-ms drift.
    const changed = position != null && (n?.position == null || Math.abs(position - n.position) >= 0.001)
    const next = changed && position && (!item.duration || position < item.duration) ? position : n?.position
    if (next === n?.position && combined.length === (n?.marks?.length || 0)) continue
    result.set(key, {
      item,
      marks: combined.sort((a, b) => a.time - b.time),
      position: next,
      before: JSON.stringify([report.folia ? undefined : n?.position, n?.marks])
    })
  }
  return result
}
