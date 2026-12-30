import { verticalWheel } from '../lib/wheel'
import { highlightBounds } from './highlightBounds'

// 每个传送门仅有一个高亮。即使子菜单事件沿 React 树冒泡，原生监听也只处理当前实体菜单。
export function bindMenuHighlight(menu: HTMLElement) {
  const mark = menu.querySelector<HTMLElement>(':scope > .menu-highlight')!
  let current: HTMLButtonElement | null = null
  let destination: { top: number; left: number; width: number; height: number } | undefined
  let point: { x: number; y: number } | undefined
  let pointing = false

  function show(item: HTMLButtonElement | null, instant = false) {
    if (!item || !menu.contains(item) || item.disabled || !item.offsetHeight) {
      current = null
      destination = undefined
      mark.style.opacity = '0'
      mark.setAttribute('data-static', '')
      return
    }
    const { top, left, width, height } = highlightBounds(menu, item, mark)
    // 异步标记更新时，只有行实际移动或改变尺寸才结束已中断的动画。
    if (
      current === item &&
      destination?.top === top &&
      destination.left === left &&
      destination.width === width &&
      destination.height === height
    )
      return
    // 比较目标行，避免按动画中的矩形判断。快速扫过时连续移动可能领先绘制位置数行。
    const previous = destination
    const slide =
      !instant &&
      previous !== undefined &&
      // 布局坐标保留两位小数，换成同精度整数比较，避免 176.8 - 77.8 大于 99。
      Math.round(Math.abs(top - previous.top) * 100) <= 3 * Math.round(Math.max(previous.height, height) * 100) &&
      // 多行译文与相邻等宽行连续变形。不同分组、跨栏和远跳不穿过其他操作。
      Math.abs(previous.width - width) < 1 &&
      current?.closest('[data-menu-grid]') === item.closest('[data-menu-grid]') &&
      !Array.from(menu.querySelectorAll<HTMLElement>('hr, .menu-heading, button:disabled')).some(
        (separator) => (separator.offsetTop - top) * (separator.offsetTop - previous.top) < 0
      )
    current = item
    destination = { top, left, width, height }
    mark.toggleAttribute('data-static', !slide)
    mark.style.transform = `translate(${left}px, ${top}px)`
    mark.style.width = width + 'px'
    mark.style.height = height + 'px'
    mark.style.opacity = '1'
  }

  function pointer(target: Element | null, instant: boolean) {
    const button = target?.closest('[data-menu-control]') ? null : target?.closest('button')
    const item = button && menu.contains(button) && !button.disabled ? button : null
    if (!instant && current === item && menu.hasAttribute('data-pointing')) return
    menu.setAttribute('data-pointing', '')
    // 方向键和回车键从指针最后选中的行继续。
    if (item && (item !== current || !instant)) {
      pointing = true
      item.focus({ preventScroll: true })
      pointing = false
    }
    show(item, instant)
  }
  function move(e: PointerEvent) {
    if (e.pointerType === 'touch') return
    // 键盘可高亮指针未进入的菜单。只有真实移动才能清除标记，布局导致的离开事件无效。
    if (!(e.target instanceof Element) || !menu.contains(e.target)) return clear()
    point = { x: e.clientX, y: e.clientY }
    pointer(e.target, false)
  }
  function clear() {
    point = undefined
    if (current) pointer(null, true)
  }
  function leave() {
    if (point) show(null)
    point = undefined
  }
  function keyboard(item: HTMLElement, instant = false) {
    point = undefined
    menu.removeAttribute('data-pointing')
    show(item instanceof HTMLButtonElement && !item.closest('[data-menu-control]') ? item : null, instant)
  }
  function focus(e: FocusEvent) {
    // 即使因悬停超时关闭子菜单也恢复焦点。
    if (!pointing && e.target instanceof HTMLButtonElement && e.target.matches('[data-list-keys] :focus-visible'))
      keyboard(e.target)
  }
  function scroll() {
    // focusin 可能先启动相邻行过渡，随后 scrollIntoView 才滚动。即使目标行没变也要停止旧位移。
    if (current) mark.setAttribute('data-static', '')
    if (point) pointer(document.elementFromPoint(point.x, point.y), true)
  }
  function wheel(e: WheelEvent) {
    if (!verticalWheel(e) || menu.scrollHeight <= menu.clientHeight) return
    e.preventDefault()
    point = { x: e.clientX, y: e.clientY }
    menu.scrollTop += e.deltaMode || Math.abs(e.deltaY) >= 40 ? Math.sign(e.deltaY) * 64 : e.deltaY
    scroll()
  }

  // 菜单达到最大高度后，插入、换行、异步可用状态和字体变化仍可能移动活动项却不改变菜单尺寸。
  function align() {
    if (point) pointer(document.elementFromPoint(point.x, point.y), true)
    else if (current) show(current, true)
  }
  const sizes = new ResizeObserver(align)
  function watch() {
    sizes.disconnect()
    sizes.observe(menu)
    for (const row of menu.children) if (row !== mark) sizes.observe(row)
  }
  const changes = new MutationObserver((records) => {
    if (records.some((r) => r.type === 'childList' && r.target === menu)) watch()
    align()
  })
  watch()
  changes.observe(menu, { subtree: true, childList: true, attributeFilter: ['disabled', 'hidden'] })
  window.addEventListener('pointermove', move, true)
  window.addEventListener('folia-pointer', clear)
  document.documentElement.addEventListener('pointerleave', clear)
  menu.addEventListener('pointerdown', move)
  menu.addEventListener('pointerleave', leave)
  menu.addEventListener('pointercancel', clear)
  menu.addEventListener('focusin', focus)
  menu.addEventListener('wheel', wheel, { passive: false })
  menu.addEventListener('scroll', scroll)
  return {
    keyboard,
    dispose() {
      changes.disconnect()
      sizes.disconnect()
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('folia-pointer', clear)
      document.documentElement.removeEventListener('pointerleave', clear)
      menu.removeEventListener('pointerdown', move)
      menu.removeEventListener('pointerleave', leave)
      menu.removeEventListener('pointercancel', clear)
      menu.removeEventListener('focusin', focus)
      menu.removeEventListener('wheel', wheel)
      menu.removeEventListener('scroll', scroll)
    }
  }
}
