import { verticalWheel } from '../lib/wheel'
import { highlightBounds } from './highlightBounds'

// 每个传送门仅有一个高亮。即使子菜单事件沿 React 树冒泡，原生监听也只处理当前实体菜单。
export function bindMenuHighlight(menu: HTMLElement) {
  const mark = menu.querySelector<HTMLElement>(':scope > .menu-highlight')!
  let current: HTMLButtonElement | null = null
  let destination: { top: number; left: number; width: number; height: number } | undefined
  let point: { x: number; y: number } | undefined
  let pointing = false
  let width = innerWidth, height = innerHeight
  function leaveWindow() {
    // 缩窗时 Chromium 可能先报告旧坐标离开视口，再分发 resize。
    // 此时指针并未接管键盘选区，不能让仍有焦点的命令失去高亮。
    if (!point && current === document.activeElement && (width !== innerWidth || height !== innerHeight)) return
    clear()
  }
  function reflow() {
    width = innerWidth
    height = innerHeight
    if (point) clear()
    else if (current) {
      mark.setAttribute('data-static', '')
      show(current, true)
    }
  }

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

  // 行高变化时外框会从旧尺寸缩放到新尺寸。中间帧的命中可能落在相邻命令，
  // 先让标记跟随当前行，再按最后一次指针位置复核。键盘接管或销毁后不再改写焦点。
  let settling: Animation | undefined
  function align() {
    const motion = menu.getAnimations().find(a => !(a instanceof CSSTransition) &&
      (a.playState === 'running' || a.playState === 'paused'))
    if (motion && motion !== settling) {
      settling = motion
      const finish = () => {
        if (settling !== motion) return
        settling = undefined
        if (point && menu.isConnected) align()
      }
      void motion.finished.then(finish, finish)
    }
    if (point && !motion) pointer(document.elementFromPoint(point.x, point.y), true)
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
  document.documentElement.addEventListener('pointerleave', leaveWindow)
  menu.addEventListener('pointerdown', move)
  menu.addEventListener('pointerleave', leave)
  menu.addEventListener('pointercancel', clear)
  menu.addEventListener('focusin', focus)
  menu.addEventListener('wheel', wheel, { passive: false })
  menu.addEventListener('scroll', scroll)
  return {
    keyboard,
    reflow,
    dispose() {
      settling = undefined
      changes.disconnect()
      sizes.disconnect()
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('folia-pointer', clear)
      document.documentElement.removeEventListener('pointerleave', leaveWindow)
      menu.removeEventListener('pointerdown', move)
      menu.removeEventListener('pointerleave', leave)
      menu.removeEventListener('pointercancel', clear)
      menu.removeEventListener('focusin', focus)
      menu.removeEventListener('wheel', wheel)
      menu.removeEventListener('scroll', scroll)
    }
  }
}
