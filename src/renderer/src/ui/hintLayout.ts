import { hintRegion, type Region } from '../../../shared/hintRegions'

const bounded = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))

// 元素边界与视觉视口共用布局坐标。屏幕坐标只用于判定悬停失效，不用于定位浮层。
export function viewport(window: Window) {
  const { innerWidth, innerHeight } = window
  const v = window.visualViewport
  const left = v?.offsetLeft ?? 0
  const top = v?.offsetTop ?? 0
  const width = Math.min(v?.width ?? innerWidth, innerWidth - left)
  const height = Math.min(v?.height ?? innerHeight, innerHeight - top)
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    density: window.devicePixelRatio * (v?.scale ?? 1)
  }
}

export type Viewport = ReturnType<typeof viewport>

export function inView(rect: DOMRect, view: Viewport | DOMRect) {
  return (
    rect.right > view.left && rect.bottom > view.top && rect.left < view.right && rect.top < view.bottom
  )
}

export function position(tip: HTMLElement, rect: DOMRect, view: Viewport, regions: Region[] | null) {
  const { innerWidth, innerHeight } = tip.ownerDocument.defaultView!
  if (!inView(rect, view)) return false
  if (regions) {
    const slice = hintRegion(view, rect, regions, innerWidth, innerHeight)
    if (!slice) return false
    view = {
      ...slice,
      width: slice.right - slice.left,
      height: slice.bottom - slice.top,
      density: view.density
    }
  }
  const narrow = view.height <= 96
  // 异形窗口的透明预留区仍属于视口，却不在原生绘制区域内。让窗口指定可显示提示的一侧。
  const size = getComputedStyle(tip)
  const preferred = size.getPropertyValue('--tip-side').trim()
  const vertical = preferred === 'top' || preferred === 'bottom'
  const inset = narrow ? 4 : 8,
    gap = vertical ? 14 : 9
  const width = Math.floor(view.width - inset * 2)
  const height = Math.floor(view.height - inset * 2)
  if (width < 48 || height < 24) return false
  const snap = (v: number) => Math.round(v * view.density) / view.density
  const above = rect.top - gap - view.top - inset
  const below = view.bottom - inset - rect.bottom - gap
  const left = rect.left - gap - view.left - inset
  const right = view.right - inset - rect.right - gap
  const across = Math.floor(Math.max(left, right))
  const center = (Math.max(view.left, rect.left) + Math.min(view.right, rect.right)) / 2
  const maxWidth = Math.min(width, narrow ? 240 : 336)
  tip.style.setProperty('--tip-space', maxWidth + 'px')
  tip.style.removeProperty('--tip-lines')
  // offsetWidth 已取整，边界矩形包含入场变换，改用未变换的分数边框盒尺寸。
  const fullWidth = parseFloat(size.width),
    fullHeight = parseFloat(size.height)
  let side: 'top' | 'bottom' | 'left' | 'right'
  if (vertical) side = preferred
  else if (above >= fullHeight) side = 'top'
  else if (below >= fullHeight) side = 'bottom'
  else if (across >= Math.min(64, fullWidth) && (across >= fullWidth || Math.max(above, below) < 64)) {
    side = left > right ? 'left' : 'right'
    if (across < fullWidth) tip.style.setProperty('--tip-space', across + 'px')
  } else side = above > below ? 'top' : 'bottom'

  const room = side === 'top' ? above : side === 'bottom' ? below : height
  if (parseFloat(size.height) > room) {
    const copy = tip.querySelector<HTMLElement>('.hint-copy')
    if (!copy) return false
    const textStyle = getComputedStyle(copy)
    const free = room - parseFloat(size.height) + parseFloat(textStyle.height)
    const lines = Math.floor(free / parseFloat(textStyle.lineHeight))
    if (lines < 1) return false
    tip.style.setProperty('--tip-lines', String(lines))
  }
  const w = parseFloat(size.width),
    h = parseFloat(size.height)
  if (h > room || w > width) return false
  const idealX =
    side === 'left' ? rect.left - gap - w : side === 'right' ? rect.right + gap : center - w / 2
  const idealY =
    side === 'top'
      ? rect.top - gap - h
      : side === 'bottom'
        ? rect.bottom + gap
        : rect.top + (rect.height - h) / 2
  const x = bounded(snap(idealX), view.left + inset, view.right - inset - w)
  const y = bounded(snap(idealY), view.top + inset, view.bottom - inset - h)
  tip.style.left = x + 'px'
  tip.style.top = y + 'px'
  tip.style.setProperty('--tip-anchor', bounded(center - x, 14, w - 14) + 'px')
  tip.dataset.side = side
  return true
}
