import type { State, Track } from './model'
import type { BiliRankEntry } from './bili'

// 公开条目缺少录音 ID 时禁止转为可播放曲目。
export type ChartLeader = {
  rank: number
  title: string
  by: string
  track?: Track
  video?: BiliRankEntry
}

export type ChartPreview = { rows: ChartLeader[]; missing: number[] }

// 短榜也可以完整。只报告来源页面能证明的空缺，包括预览中后面无条目的末位缺失。
export function chartPreviewRows(rows: ChartLeader[], slots: number, omitted: readonly number[] = []): ChartPreview {
  // 两项并列第一时，下一项可以排第三。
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

// 即使队列略过不可用榜单项，也要按出现次数匹配。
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

// 先定位再过滤，缺失录音仍占原位。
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
