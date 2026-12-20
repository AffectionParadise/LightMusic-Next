// Both elements share an offset parent. Scrolling and dialog transforms therefore
// move them together without scroll listeners or per-frame measurements.
function slidePosition(selected: HTMLElement) {
  return {
    transform: `translate(${selected.offsetLeft}px, ${selected.offsetTop}px)`,
    width: selected.offsetWidth + 'px',
    height: selected.offsetHeight + 'px'
  }
}

// If the old mark has already left the viewport, don't sweep across
// unrelated rows to catch up.
function reveal(menu: HTMLElement, target: HTMLElement, mark: HTMLElement, inset: number) {
  const top = target.offsetTop
  const bottom = top + target.offsetHeight
  const available = Math.max(target.offsetHeight, menu.clientHeight - inset)
  if (top < menu.scrollTop) menu.scrollTop = top
  else if (bottom > menu.scrollTop + available) menu.scrollTop = bottom - available

  if (mark.hidden) return false
  const viewport = menu.getBoundingClientRect()
  const source = mark.getBoundingClientRect()
  return source.bottom > viewport.top && source.top < viewport.bottom - inset
}

const active =
  ':scope > button:is([aria-current]:not([aria-current=false]), [aria-pressed=true], [aria-selected=true])'

// Track committed selection, not clicks. Keyboard, overflow menus, scroll-linked
// settings and async changes all update the same accessibility attributes.
function followSelection(node: HTMLSpanElement | null) {
  if (!node) return
  const mark = node
  const group = mark.parentElement!
  const vertical = group.classList.contains('sliding')
  const selector = vertical ? 'button[aria-current="page"]' : active
  let previous: HTMLElement | null = null
  let last: ReturnType<typeof slidePosition> | undefined
  let lastHeight = 0
  function align() {
    const target = group.querySelector<HTMLElement>(selector)
    if (!target?.offsetHeight || !target.checkVisibility({ visibilityProperty: true })) {
      mark.hidden = true
      // Opening Now Playing hides the whole library without changing pages.
      // Returning must not reveal the old selection over a manual scroll.
      if (!vertical || target !== previous) previous = null
      lastHeight = 0
      last = undefined
      return
    }
    const box = slidePosition(target)
    const inset = vertical ? parseFloat(getComputedStyle(group).scrollPaddingBottom) || 0 : 0
    if (vertical) {
      // A smaller viewport or taller player can cover the same selection
      // without changing its offset. Preserve deliberate offscreen scrolling.
      const height = Math.max(target.offsetHeight, group.clientHeight - inset)
      const bottom = target.offsetTop + target.offsetHeight - group.scrollTop
      if (target === previous && height < lastHeight && bottom > height && bottom <= lastHeight + 1) {
        group.scrollTop += bottom - height
      }
      lastHeight = height
    }
    if (
      target === previous &&
      box.transform === last?.transform &&
      box.width === last.width &&
      box.height === last.height
    )
      return
    // A resize or a refreshed count can correct the destination during a slide.
    // Removing the transition then would snap the mark to its final position.
    const changed = previous !== target
    const offscreen = vertical && changed && !reveal(group, target, mark, inset)
    const reflow = !changed && !mark.getAnimations().length
    mark.toggleAttribute('data-static', !previous || offscreen || reflow)
    mark.hidden = false
    Object.assign(mark.style, box)
    last = box
    previous = target
  }
  const sizes = new ResizeObserver(align)
  function watchSizes() {
    sizes.disconnect()
    sizes.observe(group)
    // Headings and wrappers above the active row also determine its offset.
    for (const child of group.children) {
      if (child !== mark && (vertical || child.matches('button'))) sizes.observe(child)
    }
  }
  const changes = new MutationObserver((records) => {
    if (records.some((r) => r.type === 'childList' && r.target === group)) watchSizes()
    // Switching icons-only changes the rail and every row at once. Align in
    // the same commit, ignoring unrelated updates inside download badges.
    else if (vertical && !records.some((r) => r.target === group || r.attributeName === 'aria-current'))
      return
    align()
  })
  changes.observe(group, {
    subtree: true,
    childList: true,
    attributeFilter: vertical
      ? ['aria-current', 'class']
      : ['aria-current', 'aria-pressed', 'aria-selected', 'data-hidden']
  })
  // The first ResizeObserver delivery runs before paint, after parent layout
  // effects have restored the page's own selection. Never animate a stale index.
  mark.hidden = true
  watchSizes()
  return () => {
    sizes.disconnect()
    changes.disconnect()
  }
}

export function SlidingMark() {
  return <span className="slide-mark" aria-hidden="true" ref={followSelection} />
}
