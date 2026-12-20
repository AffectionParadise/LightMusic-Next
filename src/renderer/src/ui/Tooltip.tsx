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
  const w = tip.offsetWidth,
    h = tip.offsetHeight
  const inset = innerHeight < 96 ? 4 : 8,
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
    } else if (rect.right + gap + w <= innerWidth - inset || rect.left >= inset + gap + w) {
      const left = rect.left > innerWidth - rect.right
      x = left ? rect.left - gap - w : rect.right + gap
      y = rect.top + (rect.height - h) / 2
      side = left ? 'left' : 'right'
    } else {
      y = rect.top > innerHeight - rect.bottom ? top : bottom
      side = 'inside'
    }
  }
  x = Math.round(bounded(x, inset, innerWidth - inset - w))
  tip.style.left = x + 'px'
  tip.style.top = Math.round(bounded(y, inset, innerHeight - inset - h)) + 'px'
  tip.style.setProperty('--tip-anchor', bounded(center - x, 14, w - 14) + 'px')
  tip.dataset.side = side
  tip.toggleAttribute('data-overflow', h >= innerHeight - 17)
}

function hintText(target: Trigger) {
  if (target.dataset.tip !== undefined) return target.dataset.tip.trim()
  // An icon's accessible name doubles as the hint. Never copy an entire
  // track row or a labelled form group into the bubble.
  if (target.matches('button[aria-label]') && !target.textContent?.trim())
    return target.getAttribute('aria-label')?.trim()
}

function content(tip: HTMLElement, target: Trigger) {
  const text = hintText(target)
  if (!text) return false
  const label = target.getAttribute('aria-label')?.trim()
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
  const resize = new ResizeObserver(() => {
    if (!owner || tip.hidden) return
    if (!owner.isConnected || !owner.getClientRects().length) hide()
    else position(tip, owner)
  })
  const intersection = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.target === owner && !entry.isIntersecting)) hide()
  })
  const changes = new MutationObserver(update)

  function unlink() {
    if (!described) return
    const ids = (described.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== tip.id)
    if (ids.length) described.setAttribute('aria-describedby', ids.join(' '))
    else described.removeAttribute('aria-describedby')
    described = null
  }
  function hide() {
    clearTimeout(timer)
    if (!owner) return
    owner = null
    changes.disconnect()
    resize.disconnect()
    intersection.disconnect()
    unlink()
    if (tip.hidden) return
    warmUntil = performance.now() + 360
    tip.hidePopover()
    tip.hidden = true
  }
  function update() {
    if (
      !owner ||
      !owner.isConnected ||
      !owner.getClientRects().length ||
      owner.closest(blocked) ||
      owner.matches('[aria-expanded=true]') ||
      document.querySelector(openMenu) ||
      !content(tip, owner)
    )
      return hide()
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
      tip.hidden = false
      tip.showPopover()
      resize.observe(owner)
      resize.observe(tip)
      intersection.observe(owner)
      changes.observe(owner, {
        attributes: true,
        attributeFilter: [
          'data-tip',
          'data-tip-key',
          'aria-expanded',
          'aria-label',
          'aria-description',
          'aria-keyshortcuts'
        ]
      })
    }
    position(tip, owner)
  }
  function point(event: PointerEvent | FocusEvent) {
    const source = event.target
    if (!(source instanceof Element)) return hide()
    const pointer = event instanceof PointerEvent
    if (pointer && (event.pointerType === 'touch' || event.buttons)) return hide()
    if (!pointer && !source.matches(':focus-visible')) return hide()
    const target = source.closest<Trigger>('[data-tip]') ?? source.closest<Trigger>('button[aria-label]')
    if (source.closest(blocked) || !target || target.matches('[aria-expanded=true]')) return hide()
    if (owner === target) return
    hide()
    owner = target
    timer = window.setTimeout(update, !pointer ? 110 : performance.now() < warmUntil ? 85 : 420)
  }
  function dismiss(event: Event) {
    if (event.type === 'scroll' && event.target instanceof Element && !event.target.contains(owner)) return
    // A passive hint must not consume Escape or change focus. The owner
    // still needs the same key to close a menu or cancel an edit.
    hide()
    warmUntil = 0
  }
  const controller = new AbortController()
  const { signal } = controller
  document.addEventListener('pointerover', point, { signal, capture: true })
  document.addEventListener('focusin', point, { signal, capture: true })
  document.documentElement.addEventListener('pointerleave', hide, { signal })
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
    'visibilitychange'
  ])
    window.addEventListener(event, dismiss, { signal, capture: true })
  return () => {
    controller.abort()
    hide()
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
