import { currentLine, lineEnd, type Line } from './lyrics'

export type VocalFrame = {
  anchor: number
  active: Set<Line>
  leads: number[]
  groups: Set<number>
}
type Interval = { start: number; end: number; row: number; line: Line }

// Build a static interval tree once per song. A seek has the same result as
// continuous playback, including an earlier voice still holding a long note.
export function vocalTimeline(lines: Line[]) {
  const parts: Interval[] = []
  const boundaries = new Set<number>()
  function add(row: number, line: Line, fallback: number) {
    if (line.time < 0) return
    const end = line.endTime ?? fallback
    if (end <= line.time) return
    parts.push({ start: line.time, end, row, line })
    boundaries.add(line.time)
    if (Number.isFinite(end)) boundaries.add(end)
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const next = lineEnd(lines, i, Infinity, 0)
    add(i, line, next)
    for (const voice of line.backing ?? []) add(i, voice, line.endTime ?? next)
  }
  parts.sort((a, b) => a.start - b.start)
  const times = [...boundaries].sort((a, b) => a - b)
  const ends = new Float64Array(parts.length)
  function build(lo: number, hi: number): number {
    if (lo >= hi) return -Infinity
    const mid = (lo + hi) >>> 1
    return (ends[mid] = Math.max(parts[mid].end, build(lo, mid), build(mid + 1, hi)))
  }
  build(0, parts.length)
  function position(time: number) {
    let lo = 0,
      hi = times.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (times[mid] <= time) lo = mid + 1
      else hi = mid
    }
    return lo - 1
  }
  function frame(position: number): VocalFrame {
    const t = times[position] ?? -Infinity
    const active = new Set<Line>(),
      groups = new Set<number>(),
      leads: number[] = []
    function visit(lo: number, hi: number) {
      if (lo >= hi || parts[lo].start > t) return
      const mid = (lo + hi) >>> 1
      if (ends[mid] <= t) return
      visit(lo, mid)
      const { start, end, row, line } = parts[mid]
      if (start <= t && t < end) {
        active.add(line)
        groups.add(row)
        if (lines[row] === line) leads.push(row)
      }
      visit(mid + 1, hi)
    }
    visit(0, parts.length)
    // A backing entrance cannot steal focus from a lead. In a short silence
    // retain the last position, without extending the last syllable.
    const anchor = leads[0] ?? groups.values().next().value ?? currentLine(lines, t)
    return { anchor, active, leads, groups }
  }
  return { position, frame }
}
