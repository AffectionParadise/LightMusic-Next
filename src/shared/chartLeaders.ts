import type { Track } from './model'
import type { BiliRankEntry } from './bili'

// A public listing without a recording ID must never be turned into a playable track.
export type ChartLeader = {
  rank: number
  title: string
  by: string
  track?: Track
  video?: BiliRankEntry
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
