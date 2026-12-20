import { useId, useLayoutEffect, useRef } from 'react'
import './tooltip.css'

type Trigger = HTMLElement | SVGElement

/** Give icon buttons a permanent accessible name, even while the hint is closed. */
export function iconHint(label: string) {
  return { 'aria-label': label, 'data-tip': label }
}

const bounded = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))

// Top-layer coordinates are viewport CSS pixels, including in zoomed and
// transparent windows. A strip window may have room only beside its buttons.
function position(tip: HTMLElement, owner: Trigger) {
  const rect = owner.getBoundingClientRect()
  // Measure intrinsic size before constraining a bubble beside a strip control.
  tip.style.removeProperty('--tip-space')
  let w = tip.offsetWidth,
    h = tip.offsetHeight
  const inset = innerHeight <= 96 ? 4 : 8,
    gap = 9
  const top = rect.top - gap - h
  const bottom = rect.bottom + gap
  const center = bounded(rect.left + rect.width / 2, 0, innerWidth)
  let x = center - w / 2,
    y = top
  let side = 'top'
  if (top < inset) {
    if (bottom + h <= innerHeight - inset) {
      y = bottom
      side = 'bottom'
    } else if (Math.max(rect.left, innerWidth - rect.right) >= inset + gap + Math.min(w, 64)) {
      const left = rect.left > innerWidth - rect.right
      const room = Math.floor((left ? rect.left : innerWidth - rect.right) - inset - gap)
      if (room < w) {
        tip.style.setProperty('--tip-space', room + 'px')
        w = tip.offsetWidth
        h = tip.offsetHeight
      }
      x = left ? rect.left - gap - w : rect.right + gap
      y = rect.top + (rect.height - h) / 2
      side = left ? 'left' : 'right'
    } else {
      // In a very small transparent window the trigger can fill the
      // entire surface. Never cover it with a clipped, unreadable bubble.
      return false
    }
  }
  x = Math.round(bounded(x, inset, innerWidth - inset - w))
  tip.style.left = x + 'px'
  tip.style.top = Math.round(bounded(y, inset, innerHeight - inset - h)) + 'px'
  tip.style.setProperty('--tip-anchor', bounded(center - x, 14, w - 14) + 'px')
  tip.dataset.side = side
  // The arrow extends the scroll box by seven pixels. Only measure
  // overflow at the actual viewport limit, with the arrow suppressed.
  const capped = h >= innerHeight - (innerHeight <= 96 ? 8 : 16) - 1
  tip.toggleAttribute('data-overflow', capped)
  return true
}

const actions = 'button,[role="button"],[role="switch"],[role="tab"]'
const triggers = '[data-tip],:is(' + actions + '):is([aria-label],[aria-labelledby])'

function accessibleName(target: Trigger) {
  const ids = target.getAttribute('aria-labelledby')?.trim().split(/\s+/)
  const external = ids
    ?.map((id) => document.getElementById(id)?.textContent?.trim())
    .filter(Boolean)
    .join(' ')
  return external || target.getAttribute('aria-label')?.trim()
}

function hintText(target: Trigger) {
  if (target.dataset.tip !== undefined) return target.dataset.tip.trim()
  if (!target.matches(actions)) return
  // A badge, a glyph or a caption hidden at this breakpoint is not a
  // visible label. Read layout only once the dwell timer has fired.
  const caption = target instanceof HTMLElement ? target.innerText.trim() : target.textContent?.trim()
  if (caption && !/^(?:\d+\+?|[×+−…⋯←→↑↓])$/.test(caption)) return
  return accessibleName(target)
}

function content(tip: HTMLElement, target: Trigger) {
  const text = hintText(target)
  if (!text) return false
  const label = accessibleName(target)
  const detail = target.getAttribute('aria-description')?.trim()
  const key = target.dataset.tipKey || target.getAttribute('aria-keyshortcuts')
  const heading = label && detail && text === label + ' · ' + detail
  tip.dataset.kind = key ? 'shortcut' : heading ? 'help' : 'label'
  if (key) {
    const caption = target.dataset.tipKey && label ? label : text
    const keys = target.dataset.tipKey ? [key] : key.trim().split(/\s+/)
    const badges = keys.map((value) => {
      const badge = document.createElement('kbd')
      badge.textContent = value.replace(
        /Arrow(Left|Right|Up|Down)/g,
        (_, direction: string) =>
          (({ Left: '←', Right: '→', Up: '↑', Down: '↓' }) as Record<string, string>)[direction]
      )
      return badge
    })
    tip.replaceChildren(caption, ...badges)
  } else if (heading && label && detail && detail !== label) {
    if (/^\d{1,9}\+?$/.test(detail)) {
      tip.dataset.kind = 'count'
      const count = document.createElement('b')
      count.textContent = detail
      tip.replaceChildren(label, count)
      return true
    }
    const title = document.createElement('strong')
    title.textContent = label
    const help = document.createElement('span')
    help.textContent = detail
    tip.replaceChildren(title, help)
  } else tip.textContent = text
  return true
}

const blocked = 'option, optgroup, select:open, .popup-menu, .menu-exit, [inert], .volume output'
const openMenu = 'select:open, .popup-menu:not([inert])'

// One delegated listener set per window. Observe only the active control,
// never the whole tree of virtualized rows or the playback clock.
function connect(tip: HTMLDivElement) {
  let owner: Trigger | null = null
  let timer = 0,
    warmUntil = 0
  let described: Element | null = null
  let shown = true
  let pointer = false
  let x = -1,
    y = -1,
    blockedAt: [number, number] | null = null
  let frame = 0
  let lastRect: DOMRect | undefined

  function place() {
    if (!owner || tip.hidden) return
    lastRect = owner.getBoundingClientRect()
    if (!position(tip, owner)) hide('now')
  }
  const resize = new ResizeObserver(place)
  const changes = new MutationObserver(update)

  function valid(target: Trigger) {
    if (
      !shown ||
      document.hidden ||
      !target.isConnected ||
      !target.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
      target.closest(blocked) ||
      target.matches('[aria-expanded=true]')
    )
      return false
    if (pointer) return target.contains(document.elementFromPoint(x, y))
    return target.contains(document.activeElement)
  }

  // Transforms, virtual row reuse and overlapping panels can move a control
  // without a resize or a scroll event. Only follow the single visible hint.
  function follow() {
    if (!owner || tip.hidden) return
    if (!valid(owner)) return hide('now')
    const rect = owner.getBoundingClientRect()
    if (rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth)
      return hide('now')
    if (!lastRect || lastRect.left !== rect.left || lastRect.top !== rect.top) place()
    if (owner) frame = requestAnimationFrame(follow)
  }

  function unlink() {
    if (!described) return
    const ids = (described.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== tip.id)
    if (ids.length) described.setAttribute('aria-describedby', ids.join(' '))
    else described.removeAttribute('aria-describedby')
    described = null
  }
  function hide(exit: 'normal' | 'fast' | 'now' = 'normal') {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    if (exit === 'now' && tip.dataset.exit !== 'now') tip.dataset.exit = 'now'
    if (!owner) return
    owner = null
    changes.disconnect()
    resize.disconnect()
    lastRect = undefined
    unlink()
    if (tip.hidden) return
    warmUntil = exit === 'now' ? 0 : performance.now() + 360
    tip.dataset.exit = exit
    tip.hidePopover()
    tip.hidden = true
  }
  function update() {
    if (!owner || !valid(owner) || document.querySelector(openMenu) || !content(tip, owner))
      return hide('now')
    // Keep accessible names and explicit help intact. Only describe
    // information that the control has not provided already.
    unlink()
    const text = owner.dataset.tip?.trim()
    if (
      text &&
      !owner.hasAttribute('aria-description') &&
      text !== owner.getAttribute('aria-label') &&
      text !== owner.textContent?.trim()
    ) {
      described = owner
      const ids = described.getAttribute('aria-describedby')
      described.setAttribute('aria-describedby', ids ? ids + ' ' + tip.id : tip.id)
    }
    if (tip.hidden) {
      delete tip.dataset.exit
      tip.hidden = false
      tip.showPopover()
      resize.observe(owner)
      resize.observe(tip)
      frame = requestAnimationFrame(follow)
      changes.observe(owner, {
        attributes: true,
        attributeFilter: [
          'data-tip',
          'data-tip-key',
          'aria-expanded',
          'aria-label',
          'aria-labelledby',
          'aria-description',
          'aria-keyshortcuts'
        ]
      })
    }
    place()
  }
  function point(event: PointerEvent | FocusEvent) {
    const source = event.target
    if (!(source instanceof Element)) return hide()
    if (event instanceof PointerEvent) {
      if (event.pointerType === 'touch' || event.buttons) return hide('now')
      x = event.clientX
      y = event.clientY
      if (blockedAt && x === blockedAt[0] && y === blockedAt[1]) return
      blockedAt = null
    } else if (!source.matches(':focus-visible')) return hide()
    let target = source.closest<Trigger>(triggers)
    // Preserve an explicit range on the wrapper of an editable numeric value.
    if (target?.matches('.exact-readout')) target = target.closest<Trigger>('[data-tip]')
    if (!shown || !target || source.closest(blocked) || target.matches('[aria-expanded=true]'))
      return hide()
    const byPointer = event instanceof PointerEvent
    if (owner === target && pointer === byPointer) return
    hide('fast')
    owner = target
    pointer = byPointer
    timer = window.setTimeout(update, !pointer ? 110 : performance.now() < warmUntil ? 85 : 420)
  }
  function reset() {
    blockedAt = [x, y]
    hide('now')
    warmUntil = 0
  }
  function dismiss(event: Event) {
    // Chromium can dispatch pointerover on the newly exposed row before
    // scroll. Also cancel the previous row's exit when owner is already null.
    if (
      event.type === 'scroll' &&
      owner &&
      event.target instanceof Element &&
      !event.target.contains(owner)
    )
      return
    // A passive hint must not consume Escape or change focus.
    reset()
  }
  const controller = new AbortController()
  const { signal } = controller
  const unsubscribe = window.light?.onMainVisible?.((visible) => {
    shown = visible
    if (!visible) reset()
  })
  document.addEventListener('pointerover', point, { signal, capture: true })
  document.addEventListener(
    'pointermove',
    (e) => {
      if (pointer && owner) {
        x = e.clientX
        y = e.clientY
      }
      if (blockedAt && (e.clientX !== blockedAt[0] || e.clientY !== blockedAt[1])) {
        blockedAt = null
        if (!owner && !e.buttons) point(e)
      }
    },
    { signal, capture: true, passive: true }
  )
  document.addEventListener('focusin', point, { signal, capture: true })
  document.documentElement.addEventListener('pointerleave', () => hide(), { signal })
  for (const event of [
    'pointerdown',
    'pointercancel',
    'keydown',
    'scroll',
    'focusout',
    'blur',
    'resize',
    'dragstart',
    'contextmenu',
    'fullscreenchange',
    'visibilitychange',
    'pagehide'
  ])
    window.addEventListener(event, dismiss, { signal, capture: true })
  return () => {
    unsubscribe?.()
    controller.abort()
    reset()
  }
}

export function Hints() {
  const tip = useRef<HTMLDivElement>(null)
  const id = useId()
  useLayoutEffect(() => connect(tip.current!), [])
  return (
    <div ref={tip} role="tooltip" dir="auto" popover="manual" id={id} className="control-hint" hidden />
  )
}
