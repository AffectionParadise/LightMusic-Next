import type { Line } from './historyView'

export const headingHeight = 43
const rowHeight = 64
// Both heights are fixed. Store a single offset per line; a scroll only needs
// the visible window and the last header before it.
export function historyLayout(lines: Line[]) {
  const offsets = new Uint32Array(lines.length + 1)
  const heads: number[] = []
  for (let i = 0; i < lines.length; i++) {
    const heading = lines[i].day !== undefined
    if (heading) heads.push(i)
    offsets[i + 1] = offsets[i] + (heading ? headingHeight : rowHeight)
  }
  const height = offsets[lines.length]
  function indexAt(y: number) {
    let lo = 0,
      hi = lines.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (offsets[mid + 1] <= y) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  function windowAt(top: number, size: number) {
    const visible = indexAt(top)
    let lo = 0,
      hi = heads.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (heads[mid] <= visible) lo = mid + 1
      else hi = mid
    }
    // Advance the overscan window in small blocks instead of rerendering each pixel.
    const first = Math.max(0, Math.floor(visible / 4) * 4 - 5)
    const end = Math.min(lines.length, Math.ceil((indexAt(top + size) + 1) / 4) * 4 + 5)
    return { first, end, sticky: heads[lo - 1] ?? -1 }
  }
  return { offsets, heads, height, indexAt, windowAt }
}
