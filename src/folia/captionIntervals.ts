import type { StageCaption } from '../core/foliaCaptions'

// 普通歌词跟随舞台索引，和声可能早于主唱或跨句。每帧只二分查找时间段，
// 起点、终点都与 Folia 一样包含当前时刻，回跳时无须按播放顺序重放事件。
export function captionIntervals(captions: StageCaption[][]) {
  const harmony: StageCaption[] = []
  const starts = new Set<number>()
  const ends = new Set<number>()
  const leads = new Map<number, StageCaption[]>()
  for (const group of captions) for (const row of group) {
    starts.add(row.from)
    ends.add(row.to)
    if (row.harmony) harmony.push(row)
    else {
      if (!leads.has(row.from)) leads.set(row.from, [])
      leads.get(row.from)!.push(row)
    }
  }
  const edges = [
    ...Array.from(starts, time => ({ time, end: false })),
    ...Array.from(ends, time => ({ time, end: true }))
  ].sort((a, b) => a.time - b.time || Number(a.end) - Number(b.end))
  function locate(time: number) {
    let left = 0, right = edges.length
    while (left < right) {
      const mid = (left + right) >>> 1
      const edge = edges[mid]
      if (edge.time < time || (!edge.end && edge.time === time)) left = mid + 1
      else right = mid
    }
    return left
  }
  function rows(segment: number, start?: number) {
    if (!segment) return []
    const edge = edges[segment - 1]
    const active = (r: StageCaption) => r.from <= edge.time && (edge.end ? edge.time < r.to : edge.time <= r.to)
    const main = start == null ? [] : leads.get(start) ?? []
    return [...main.filter(active), ...harmony.filter(active)]
  }
  return { locate, rows }
}
