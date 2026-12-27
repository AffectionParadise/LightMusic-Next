// Each portal owns exactly one highlight. Native listeners stay inside the
// physical menu, even when React bubbles a child menu's events to its parent.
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
    const top = item.offsetTop
    const left = item.offsetLeft
    const width = item.offsetWidth
    const height = item.offsetHeight
    // An async badge update does not end an interrupted animation unless
    // the row actually moved or changed size.
    if (
      current === item &&
      destination?.top === top &&
      destination.left === left &&
      destination.width === width &&
      destination.height === height
    )
      return
    // Compare intended rows, never the in-flight rectangle. Successive moves
    // can be several rows ahead of the painted position during a fast sweep.
    const previous = destination
    const slide =
      !instant &&
      previous !== undefined &&
      Math.abs(top - previous.top) <= 3 * height &&
      previous.width === width &&
      previous.height === height &&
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
    const button = target?.closest('button')
    const item = button && menu.contains(button) && !button.disabled ? button : null
    if (!instant && current === item && menu.hasAttribute('data-pointing')) return
    menu.setAttribute('data-pointing', '')
    // Arrow keys and Enter must continue from the row the pointer last chose.
    if (item && (item !== current || !instant)) {
      pointing = true
      item.focus({ preventScroll: true })
      pointing = false
    }
    show(item, instant)
  }
  function move(e: PointerEvent) {
    if (e.pointerType === 'touch') return
    // Keyboard navigation can highlight a menu the cursor never entered.
    // Only real movement, not a layout-driven pointerleave, retires that mark.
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
  function keyboard(item: HTMLButtonElement, instant = false) {
    point = undefined
    menu.removeAttribute('data-pointing')
    show(item, instant)
  }
  function focus(e: FocusEvent) {
    // Dismissing a child restores focus even when its hover timeout fired.
    if (!pointing && e.target instanceof HTMLButtonElement && e.target.matches('[data-list-keys] :focus-visible'))
      keyboard(e.target)
  }
  function scroll() {
    if (point) pointer(document.elementFromPoint(point.x, point.y), true)
  }
  function wheel(e: WheelEvent) {
    if (e.ctrlKey || e.deltaX || !e.deltaY || menu.scrollHeight <= menu.clientHeight) return
    e.preventDefault()
    point = { x: e.clientX, y: e.clientY }
    menu.scrollTop += e.deltaMode || Math.abs(e.deltaY) >= 40 ? Math.sign(e.deltaY) * 64 : e.deltaY
    scroll()
  }

  // Item insertion, wrapping, async availability and font changes may shift
  // the active item without resizing a menu that has already hit max-height.
  function align() {
    if (point) scroll()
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
