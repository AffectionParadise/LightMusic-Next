import { songSections, type SongSection } from '../../shared/songSections'
import { obj } from '../media/remote'

type Row = Record<string, unknown>
const number = (v: unknown) =>
  typeof v === 'number' ? v : typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v.trim()) ? Number(v) : NaN

// Read only named musical timestamps. A search match, an audio peak and an
// arbitrary playable_range have different semantics even if the times coincide.
export function sectionFields(source: string | undefined, row: Row, duration: number) {
  const found: SongSection[] = []
  function add(kind: SongSection['kind'], start: unknown, end?: unknown, length?: unknown, unit = 1000) {
    const begin = number(start)
    if (!Number.isFinite(begin)) return
    let stop = end != null ? number(end) : undefined
    if (stop === undefined && length != null && number(length) !== 0) stop = begin + number(length)
    found.push({ kind, start: begin / unit, end: stop === undefined ? undefined : stop / unit })
  }
  for (const field of ['chorus', 'refrain', 'climax'] as const) {
    const kind = field === 'refrain' ? 'chorus' : field
    const value = row[field]
    if (value && typeof value === 'object') {
      for (const part of Array.isArray(value) ? value.slice(0, 12) : [value]) {
        const v = obj(part)
        add(
          kind,
          v.startTime ?? v.start_time ?? v.startMs ?? v.start,
          v.endTime ?? v.end_time ?? v.endMs ?? v.end,
          v.duration ?? v.timelength
        )
        if (v.startSeconds != null) add(kind, v.startSeconds, v.endSeconds, v.durationSeconds, 1)
      }
    }
    add(
      kind,
      row[field + '_start'] ?? row[field + 'StartTime'] ?? row[field + 'StartMs'],
      row[field + '_end'] ?? row[field + 'EndTime'] ?? row[field + 'EndMs']
    )
  }
  if (source === 'KW') {
    // The two refrain offsets share a container with unrelated billing
    // fields. No access or quality decisions are derived from this record.
    const v = obj(row.payInfo)
    add('chorus', v.refrain_start, v.refrain_end)
  }
  if (source === 'QS') add('vocal', obj(row.first_vocal).start)
  return songSections(found, duration)
}
