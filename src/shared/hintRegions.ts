// Electron 内容区与显示器边界共用 DIP 坐标，仅发送相对窗口归一化后的交集。渲染进程已知含用户缩放的 CSS 尺寸。
type Box = { x: number; y: number; width: number; height: number }
export type Region = [number, number, number, number]

export function visibleRegions(win: Box, displays: readonly Box[]): Region[] | null {
  if (win.width <= 0 || win.height <= 0 || !displays.length) return null
  const regions: Region[] = []
  for (const d of displays) {
    const left = Math.max(0, d.x - win.x)
    const top = Math.max(0, d.y - win.y)
    const right = Math.min(win.width, d.x + d.width - win.x)
    const bottom = Math.min(win.height, d.y + d.height - win.y)
    if (right <= left || bottom <= top) continue
    // 多数移动始终在同一屏幕内，无需更新 IPC。
    if (left === 0 && top === 0 && right === win.width && bottom === win.height) return null
    regions.push([left / win.width, top / win.height, right / win.width, bottom / win.height])
  }
  return regions
}

type Edges = { left: number; top: number; right: number; bottom: number }

// 按触发区域所占面积最大的屏幕定位，忽略窗口主体分布，跨屏均分时稳定选择同一侧。
export function hintRegion(view: Edges, target: Edges, regions: Region[], width: number, height: number) {
  let best: Edges | undefined
  let coverage = 0
  for (const [x0, y0, x1, y1] of regions) {
    const left = Math.max(view.left, x0 * width),
      right = Math.min(view.right, x1 * width)
    const top = Math.max(view.top, y0 * height),
      bottom = Math.min(view.bottom, y1 * height)
    const dx = Math.min(target.right, right) - Math.max(target.left, left)
    const dy = Math.min(target.bottom, bottom) - Math.max(target.top, top)
    if (dx <= 0 || dy <= 0) continue
    const pixels = dx * dy
    if (
      pixels > coverage ||
      (pixels === coverage && best && (left < best.left || (left === best.left && top < best.top)))
    ) {
      best = { left, top, right, bottom }
      coverage = pixels
    }
  }
  return best
}

export function parseHintRegions(data?: string): Region[] | null {
  if (!data) return null
  try {
    const list: unknown = JSON.parse(data)
    if (
      Array.isArray(list) &&
      list.every(
        (r) => Array.isArray(r) && r.length === 4 && r.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
      )
    )
      return list
  } catch {
    /* 快照无效时回退至可视视口。 */
  }
  return null
}
