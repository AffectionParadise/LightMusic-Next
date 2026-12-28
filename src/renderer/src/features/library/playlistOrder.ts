import { compareTracks, sorts } from '../../../../core/lists'
import type { Track } from '../../../../shared/model'

type Order = {sort: string; desc: boolean}

export function playlistOrder(order: string): Order {
  const [field, direction] = order.split('/')
  return { sort: sorts.find(([id]) => id === field)?.[0] ?? '', desc: direction === 'desc' }
}

// 展示与播放共用排序。保留原始位置，重复歌曲仍能从所指行开始播放。
export function sortedRows<T extends { t: Track }>(rows: T[], order: Order) {
  if (!order.sort) return rows
  const compare = compareTracks(order.sort, order.desc)
  return rows.slice().sort((a, b) => compare(a.t, b.t))
}
