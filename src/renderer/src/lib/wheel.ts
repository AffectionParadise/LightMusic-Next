import { useEffect } from 'react'
import { advanceScroll, scrollByStep, type ScrollState } from '../../../core/componentMotion'

type WheelInput = Pick<WheelEvent, 'defaultPrevented' | 'deltaX' | 'deltaY' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>

// 缩放、横向手势和组合键不能顺带切换音量或歌词行。
export function verticalWheel(e: WheelInput) {
  return !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey &&
    Math.abs(e.deltaY) > Math.abs(e.deltaX)
}

// scrollHeight 和 clientHeight 会取整，scrollTop 在分数缩放下仍有小数。
export function canScrollVertically(el: HTMLElement, delta: number) {
  const end = el.scrollHeight - el.clientHeight
  return end > 0 && (delta < 0 ? el.scrollTop > 0 : el.scrollTop < end - 1)
}

const smoothAreas = '.lyric-scroll,.scroll,.pref-page,.body,.jobs,aside,.pref-grid nav'

// 按实际滚动链查找。嵌套区可能没有列表标记，窄窗也可能把滚动权交给祖先。
function scrollOwner(start: Element, deltaY: number) {
  const view = start.ownerDocument.defaultView
  if (!view) return
  for (let el: Element | null = start; el; el = el.parentElement) {
    if (el instanceof view.HTMLElement) {
      const style = view.getComputedStyle(el)
      if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
        if (canScrollVertically(el, deltaY)) return el
        if (style.overscrollBehaviorY !== 'auto') return
      }
      if (el.matches('dialog,[role="dialog"],.popup-layer,.backdrop')) return
    }
  }
}

export function wheelPixels(e: WheelEvent, size: number) {
  return e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? size : 1)
}

// 代转的滚轮没有浏览器的增量累积。保留尚未跨过设备像素或吸附行的距离，
// 换向、手势结束、外部定位和到达边界后都从实际位置重新开始。
export function forwardedWheel(el: HTMLElement, axis: 'top' | 'left' = 'top') {
  const position = axis === 'left' ? 'scrollLeft' : 'scrollTop'
  let last = 0
  let stamp = 0
  let previous = 0
  let pending = 0
  return (delta: number) => {
    if (!Number.isFinite(delta) || !delta) return
    const now = performance.now()
    const start = el[position]
    if (start !== last || delta * previous < 0 || now - stamp > 160) pending = 0
    stamp = now
    previous = delta
    const target = start + pending + delta
    el.scrollTo({ [axis]: target, behavior: 'instant' })
    last = el[position]
    const rest = target - last
    // 分数缩放下实际末端可略大于取整的高度差。向上离开末端时只检查上界，反向亦然。
    const within = delta < 0 ? target > 0 : target < (axis === 'left'
      ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight)
    pending = within && (Math.abs(rest) < 1 || rest * delta > 0) ? rest : 0
  }
}

// 主界面按设置平滑滚动。内嵌页和独立窗口沿用原生步长，也要阻止数字框的隐式增减。
export function useScrollMotion(host: Window, step?: number, reduced?: boolean) {
  useEffect(() => {
    const doc = host.document
    const view = doc.defaultView
    let target: HTMLElement | undefined,
      state: ScrollState | undefined,
      frame = 0,
      stamp = 0,
      last = 0
    function stop() {
      if (frame) host.cancelAnimationFrame(frame)
      frame = 0
      state = undefined
      target = undefined
    }
    function tick(now: number) {
      if (
        !target?.isConnected ||
        target.closest('[inert]') ||
        !state ||
        target.dataset.following ||
        Math.abs(target.scrollTop - last) > 1
      )
        return stop()
      state = advanceScroll(
        state,
        Math.max(0, (now - stamp) / 1000),
        target.scrollHeight - target.clientHeight
      )
      stamp = now
      target.scrollTop = state.position
      last = target.scrollTop
      if (state.position === state.destination) stop()
      else frame = host.requestAnimationFrame(tick)
    }
    function wheel(e: WheelEvent) {
      const node = e.target
      if (e.defaultPrevented || !view || !(node instanceof view.Element)) return stop()
      const editing = node === doc.activeElement && node.matches('input[type=number]')
      const vertical = verticalWheel(e)
      // Chromium 会把滚轮直接变成 input/change。保留焦点、选区及无效草稿，不通过失焦规避。
      if (editing) e.preventDefault()
      if (!vertical || (!step && !editing) || node.closest('select:open, .popup-menu, [inert]')) return stop()
      // 长文本编辑期间锁住上下边界，内容已能完整显示的输入框允许外层继续滚动。
      if (node instanceof view.HTMLTextAreaElement && node === doc.activeElement &&
        node.scrollHeight > node.clientHeight) {
        if (!canScrollVertically(node, e.deltaY)) e.preventDefault()
        return stop()
      }
      const rail = node.closest<HTMLElement>('[data-wheel-page]')
      const page = rail?.dataset.wheelPage ? doc.getElementById(rail.dataset.wheelPage) : null
      if (rail && page) {
        e.preventDefault()
        const end = rail.scrollWidth - rail.clientWidth
        if (end > 1 && (e.deltaY < 0 ? rail.scrollLeft > 1 : rail.scrollLeft < end - 1)) {
          rail.scrollLeft += wheelPixels(e, rail.clientWidth)
          return stop()
        }
      }
      // 高精度手势优先由浏览器处理。数字框和独立页签已拦截默认行为，须显式交给滚动区。
      const fine = !!e.deltaX || (!e.deltaMode && Math.abs(e.deltaY) < 40)
      if (fine && !editing && !page) return stop()
      const el = scrollOwner(page ?? node, e.deltaY)
      if (!el) return stop()
      if (!step || fine || !el.matches(smoothAreas) || el.hasAttribute('data-list-nested')) {
        if (editing || page) el.scrollTop += wheelPixels(e, el.clientHeight)
        return stop()
      }
      e.preventDefault()
      if (target !== el || Math.abs(el.scrollTop - last) > 1) stop()
      const preview = el.matches('.pref-page') && el.querySelector<HTMLElement>('.desk-preview')
      const distance = preview
        ? Math.min(step, Math.max(40, el.clientHeight - preview.offsetHeight - 44))
        : step
      const next = scrollByStep(
        state,
        el.scrollTop,
        Math.sign(e.deltaY) * distance,
        el.scrollHeight - el.clientHeight
      )
      if (reduced) {
        el.scrollTop = next.destination
        return
      }
      target = el
      last = el.scrollTop
      state = next
      if (!frame) {
        stamp = host.performance.now()
        frame = host.requestAnimationFrame(tick)
      }
    }
    host.addEventListener('wheel', wheel, { passive: false })
    host.addEventListener('pointerdown', stop, true)
    host.addEventListener('keydown', stop, true)
    host.addEventListener('blur', stop)
    return () => {
      stop()
      host.removeEventListener('wheel', wheel)
      host.removeEventListener('pointerdown', stop, true)
      host.removeEventListener('keydown', stop, true)
      host.removeEventListener('blur', stop)
    }
  }, [host, step, reduced])
}
