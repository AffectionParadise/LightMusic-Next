// 滚动、键盘定位和虚拟行共用同一组边界。独立参数页也会测量，避免依赖主窗口的浏览记录。
export function listInsets(el: HTMLElement) {
  const style = getComputedStyle(el)
  const top = parseFloat(style.scrollPaddingTop) || 0
  const dock = parseFloat(style.scrollPaddingBottom) || 0
  const height = el.clientHeight - top - dock
  // 换行标签在右侧留位，不必在按钮上方再容纳一行。极矮列表仍给末行留出操作高度。
  const inside = el.dataset.returnSide === 'inside'
  const size = el.clientWidth < 68 || (inside ? height <= 60 : height < 108) ? 24 : 40
  const space = size === 40 ? 60 : Math.min(36, Math.max(26, height - size))
  const paddingEnd = parseFloat(style.paddingInlineEnd) || 0
  return { top, height, dock, size, space, paddingEnd, bottom: dock + space, overflow: style.overflowY, gap: parseFloat(style.rowGap) || 0 }
}

const edgeGap = 8

// 锚点位于边框外沿。横向和纵向都以可滚动内容为准，排除边框和原生滚动条。
export function returnPlacement(el: HTMLElement, parent: HTMLElement | null, bounds: ReturnType<typeof listInsets>) {
  const { top, dock, size, space, paddingEnd } = bounds
  const outside = el.dataset.returnSide === 'true'
  const reserve = outside ? Math.max(size + 12, space) : space
  const right = Math.max(0, el.offsetWidth - el.clientLeft - el.clientWidth)
  const bottom = Math.max(0, el.offsetHeight - el.clientTop - el.clientHeight)
  const edge = Math.min(edgeGap, Math.max(0, (el.clientWidth - size) / 2))
  let inset = outside ? -(reserve + size) / 2 : right + edge
  const outer = parent && listInsets(parent)
  const limit = outer && (outer.overflow === 'auto' || outer.overflow === 'scroll') ? Math.max(0, outer.height) : null
  // 外层允许滚动不代表有回顶按钮。用滚动前的最下沿判断停靠区能否相交，避免随滚动左右跳动。
  if (!outside && limit !== null && outer && parent?.matches('[data-return-space]:not([data-return-side])')) {
    const outerRect = parent.getBoundingClientRect()
    const innerRect = el.getBoundingClientRect()
    if (innerRect.bottom + parent.scrollTop > outerRect.bottom - outer.bottom) {
      const gap = outerRect.left + parent.clientLeft + parent.clientWidth - (innerRect.left + el.clientLeft + el.clientWidth)
      inset += Math.min(Math.max(0, el.clientWidth - size - edge), Math.max(0, outer.size + edgeGap - gap))
    }
  }
  // 对称的滚动留白仅用于键盘定位。底部播放栏实际覆盖内容时，按钮才需整体上移。
  const covered = dock !== top && dock > edgeGap ? dock : 0
  const clearance = bottom + covered + Math.min(edgeGap, reserve - size)
  // 表单只补齐边距和焦点环。标签列表的内边距由本次测量直接给出，不重复扣除旧值。
  const inline = Math.max(0, inset + size + 4 - right - (el.dataset.returnSide === 'inside' ? 0 : paddingEnd))
  return { reserve, limit, inset, inline, clearance }
}
