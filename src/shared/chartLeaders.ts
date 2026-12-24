import type { State, Track } from './model'
import type { BiliRankEntry } from './bili'

// A public listing without a recording ID must never be turned into a playable track.
export type ChartLeader = {
  rank: number
  title: string
  by: string
  track?: Track
  video?: BiliRankEntry
}

export type ChartPreview = { rows: ChartLeader[]; missing: number[] }

// A short chart is complete. Only report gaps supported by the source page,
// including a missing final slot that has no visible successor in the preview.
export function chartPreviewRows(rows: ChartLeader[], slots: number, omitted: readonly number[] = []): ChartPreview {
  // Two entries tied for first can legitimately be followed by rank three.
  const occupied = new Set<number>()
  for (const { rank } of rows) {
    if (!leaderRank(rank)) continue
    let slot = rank
    while (occupied.has(slot)) slot++
    occupied.add(slot)
  }
  const missing = [1, 2, 3].filter((n) =>
    !occupied.has(n) && (n <= slots || omitted.includes(n) || rows.some((row) => row.rank > n)))
  return { rows, missing }
}

// Match the occurrence, even if the queue omits unavailable chart entries.
export function currentChartRow(ids: readonly string[], { queue, current }: Pick<State, 'queue' | 'current'>) {
  const cursor = queue.findIndex((entry) => entry.key === current)
  if (cursor < 0) return -1
  const id = queue[cursor].id
  const first = ids.indexOf(id)
  if (first < 0 || ids.indexOf(id, first + 1) < 0) return first
  let row = first
  for (let i = 0; i < cursor; i++) {
    if (queue[i].id !== id) continue
    row = ids.indexOf(id, row + 1)
    if (row < 0) return first
  }
  return row
}

// Resolve positions before filtering. A missing recording still occupies its slot.
export function chartRanks(positions: (number | undefined)[], missing: readonly number[] = []) {
  const gaps = new Set(missing)
  const known = new Set(positions.filter((n) => n != null && Number.isSafeInteger(n) && n > 0))
  let slot = 0
  return positions.map((rank) => {
    if (rank != null && known.has(rank)) {
      slot = Math.max(slot, rank)
      return rank
    }
    do slot++
    while (gaps.has(slot) || known.has(slot))
    return slot
  })
}

export function leaderRank(rank?: number) {
  return rank === 1 || rank === 2 || rank === 3 ? rank : undefined
}
