const size = 40
const edgeGap = 8
const focusGap = 4
const sideSpace = size + edgeGap * 2

// 滚动、键盘定位和虚拟行共用同一组边界。独立参数页也会测量，避免依赖主窗口的浏览记录。
export function listInsets(el: HTMLElement) {
  const style = getComputedStyle(el)
  const top = parseFloat(style.scrollPaddingTop) || 0
  const dock = parseFloat(style.scrollPaddingBottom) || 0
  const height = el.clientHeight - top - dock
  // 矮列表放不下按钮和一整行时在行尾留位，不缩小按钮，也不把末行滚出可见区。
  // 有大封面和结束提示的列表用常规排版的最小高度，避免按压缩后的行高反复切换。
  const minHeight = Math.max(108, Number(el.dataset.returnMinHeight) || 0)
  const short = !el.dataset.returnDock && height < minHeight && el.clientWidth >= 132
  const space = short || el.dataset.returnDock ? 0 : size + edgeGap + focusGap
  const padding = parseFloat(style.paddingBottom) || 0
  const spaced = style.display === 'grid' || (style.display === 'flex' && style.flexDirection === 'column')
  const gap = spaced ? parseFloat(style.rowGap) || 0 : 0
  return { top, height, dock, size, short, space, padding, gap, bottom: dock + space, overflow: style.overflowY }
}

// 滚动定位留白可能包含卡片内边距。只有真正覆盖按钮的底栏和引导卡片才是可见边界。
export function returnOverlap(el: HTMLElement) {
  const main = el.closest('.library-wrap')?.closest('main')
  if (!main) return 0
  const rect = el.getBoundingClientRect()
  const right = rect.left + el.clientLeft + el.clientWidth - edgeGap
  const bottom = rect.top + el.clientTop + el.clientHeight
  let covered = 0
  for (const overlay of main.querySelectorAll(':scope > .playback-bar, :scope > .qs-player')) {
    const box = overlay.getBoundingClientRect()
    if (box.width && box.height && box.left < right && box.right > right - size && box.bottom > rect.top)
      covered = Math.max(covered, bottom - box.top)
  }
  return covered
}

// 锚点位于边框外沿。横向和纵向都以可滚动内容为准，排除边框和原生滚动条。
export function returnPlacement(el: HTMLElement, parent: HTMLElement | null, bounds: ReturnType<typeof listInsets>, covered = 0) {
  const { size, space, short } = bounds
  const dock = el.dataset.returnDock
  const outer = parent && listInsets(parent)
  const limit = outer && (outer.overflow === 'auto' || outer.overflow === 'scroll') ? Math.max(0, outer.height) : null
  // 标题已经包含按钮，列表和外层滚动区都无需为它让位。
  if (dock === 'header' || dock === 'toolbar') return { reserve: 0, limit, inset: 0, inline: 0, clearance: 0, tail: 0 }
  const reserve = dock === 'side' ? sideSpace : space
  const right = Math.max(0, el.offsetWidth - el.clientLeft - el.clientWidth)
  const bottom = Math.max(0, el.offsetHeight - el.clientTop - el.clientHeight)
  const edge = Math.min(edgeGap, Math.max(0, (el.clientWidth - size) / 2))
  let inset = dock === 'side' ? -(reserve + size) / 2 : right + edge
  // 外层允许滚动不代表有回顶按钮。用滚动前的最下沿判断停靠区能否相交，避免随滚动左右跳动。
  if (!dock && limit !== null && outer && parent?.matches('[data-return-space]:not([data-return-dock])')) {
    const outerRect = parent.getBoundingClientRect()
    const innerRect = el.getBoundingClientRect()
    if (innerRect.bottom + parent.scrollTop > outerRect.bottom - outer.bottom) {
      const gap = outerRect.left + parent.clientLeft + parent.clientWidth - (innerRect.left + el.clientLeft + el.clientWidth)
      inset += Math.min(Math.max(0, el.clientWidth - size - edge), Math.max(0, outer.size + edgeGap - gap))
    }
  }
  const clearance = bottom + covered + edgeGap
  // 键盘定位也会用到 scroll-padding。只扣除播放栏等实际遮住的内边距，否则表单会多出一段空白。
  const available = Math.max(0, bounds.padding - covered)
  // 行距随伪元素一起生成，差额小于行距时仍要保留它。
  const tail = available < space ? Math.max(1, space - available - bounds.gap) : 0
  // 只有无法同时放下按钮和一整行的短列表需要侧向避让。
  const inline = short ? Math.max(0, inset + size + focusGap - right) : 0
  return { reserve, limit, inset, inline, clearance, tail }
}
