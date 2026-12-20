// A customizable select renders its children in the scrolling ::picker layer.
// Keep one non-option there so the browser still owns focus, keys and commits.
export function createPickerHighlight() {
  const mark = document.createElement('span')
  mark.className = 'picker-highlight'
  mark.setAttribute('aria-hidden', 'true')
  let current: HTMLElement | null = null
  let lastTarget: EventTarget | null = null

  function clear() {
    lastTarget = null
    if (!current) return
    current = null
    sizes.disconnect()
    changes.disconnect()
    mark.parentElement?.removeEventListener('pointerleave', clear)
    mark.remove()
  }

  function align() {
    if (!current?.isConnected || !current.offsetHeight) return clear()
    // offsetTop ignores the in-flight transform. Subtract the origin since
    // Chromium reports picker offsets relative to the document, even on scroll.
    const x = current.offsetLeft - mark.offsetLeft
    const y = current.offsetTop - mark.offsetTop
    mark.style.width = current.offsetWidth + 'px'
    mark.style.height = current.offsetHeight + 'px'
    mark.style.transform = `translate(${x}px, ${y}px)`
  }
  const sizes = new ResizeObserver(align)
  const changes = new MutationObserver(clear)

  function move(target: EventTarget | null) {
    if (target === lastTarget) return
    const row =
      target instanceof Element
        ? target.closest<HTMLElement>(
            'option, .lookup-tips > [role="option"], .command-list > [role="option"]'
          )
        : null
    const menu = row?.closest<HTMLElement>('select:open, .lookup-tips, .command-list')
    if (!row || !menu || row.matches(':disabled, [aria-disabled="true"]')) {
      clear()
      lastTarget = target
      return
    }
    if (current === row) {
      lastTarget = target
      return
    }
    if (menu !== mark.parentElement) {
      clear()
      menu.append(mark)
      menu.addEventListener('pointerleave', clear)
      // Drop the temporary child if React replaces or extends the results.
      changes.observe(menu, { childList: true, subtree: true, attributeFilter: ['disabled', 'hidden'] })
    }
    // First entry has no previous row. Subsequent changes retarget the same
    // CSS transition from its interpolated position, including on reversal.
    mark.toggleAttribute('data-sliding', !!current)
    lastTarget = target
    current = row
    sizes.disconnect()
    sizes.observe(row)
    align()
  }
  return { move, clear }
}
