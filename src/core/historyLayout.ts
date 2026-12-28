import type { Line } from './historyView'

export const headingHeight = 43
const rowHeight = 64
// 两种高度固定，每行只存一个偏移。滚动时仅需可见窗口及其前一个标题。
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
    // 按小块推进预渲染窗口，避免逐像素重绘。
    const first = Math.max(0, Math.floor(visible / 4) * 4 - 5)
    const end = Math.min(lines.length, Math.ceil((indexAt(top + size) + 1) / 4) * 4 + 5)
    return { first, end, sticky: heads[lo - 1] ?? -1 }
  }
  return { offsets, heads, height, indexAt, windowAt }
}
