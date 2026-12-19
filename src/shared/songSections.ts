// Absolute media seconds, independent of the lyric offset and playback speed.
export type SongSection = {
  kind: 'chorus' | 'climax' | 'vocal'
  start: number
  end?: number
  estimate?: 'lyrics' | 'combined' | 'audio'
}

// Apply the catalogue duration first and the actual media length once known.
// A point cue has no implicit end, even when a later lyric is known.
export function songSections(value: unknown, duration: number): SongSection[] {
  if (!Array.isArray(value)) return []
  const limit = duration > 0 && Number.isFinite(duration) ? duration : 86400
  const result: SongSection[] = []
  for (const row of value.slice(0, 48)) {
    if (!row || typeof row !== 'object') continue
    const { kind, start, end } = row
    if (!['chorus', 'climax', 'vocal'].includes(kind)) continue
    if (!Number.isFinite(start) || start < 0 || start >= limit) continue
    if (end !== undefined && (!Number.isFinite(end) || end <= start || end > limit + 1)) continue
    if (end === undefined && start === 0) continue
    if (start === 0 && end >= limit - 1) continue
    const found = result.find((s) => s.start === start && s.kind === kind)
    if (found) {
      if (found.end === undefined && end !== undefined) found.end = Math.min(limit, end)
      continue
    }
    const part: SongSection = end === undefined ? { kind, start } : { kind, start, end: Math.min(limit, end) }
    if (kind === 'chorus' && ['lyrics', 'combined', 'audio'].includes(row.estimate))
      part.estimate = row.estimate
    result.push(part)
  }
  return result.sort((a, b) => a.start - b.start).slice(0, 12)
}
