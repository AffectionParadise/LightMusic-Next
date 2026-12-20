import { useLayoutEffect, useMemo } from 'react'

export type CoverPosition = { key: string; bounds: DOMRect; radius: string; width: number }
const scrollSelector = '.scroll, [data-cover-viewport]'

// Dialogs disappear before the next route mounts. Pass only geometry to that route.
export function coverPosition(cover: HTMLElement, key: string, viewport = cover.closest(scrollSelector)) {
  const bounds = cover.getBoundingClientRect()
  if (!visible(bounds, viewport)) return
  const style = getComputedStyle(cover)
  return { key, bounds, radius: style.borderRadius, width: parseFloat(style.width) || bounds.width }
}

function visible(bounds: DOMRect, viewport?: Element | null) {
  const clip = viewport?.getBoundingClientRect()
  return (
    bounds.width > 0 &&
    bounds.height > 0 &&
    bounds.bottom > (clip?.top ?? 0) &&
    bounds.top < (clip?.bottom ?? innerHeight) &&
    bounds.right > (clip?.left ?? 0) &&
    bounds.left < (clip?.right ?? innerWidth)
  )
}

// A virtual shelf and a split pane clip their children. Only when the path
// crosses that boundary, lift a noninteractive copy out of the scroller.
function lift(target: HTMLElement, bounds: DOMRect) {
  const copy = target.cloneNode(true) as HTMLElement
  const style = getComputedStyle(target)
  copy.removeAttribute('data-entity-key')
  copy.setAttribute('aria-hidden', 'true')
  copy.inert = true
  copy.dataset.coverFlight = ''
  Object.assign(copy.style, {
    position: 'fixed',
    pointerEvents: 'none',
    margin: '0',
    zIndex: '1000',
    left: bounds.left + 'px',
    top: bounds.top + 'px',
    width: bounds.width + 'px',
    height: bounds.height + 'px',
    borderRadius: style.borderRadius,
    boxShadow: style.boxShadow,
    objectFit: style.objectFit,
    color: style.color,
    background: style.background,
    transition: 'none'
  })
  const image = copy instanceof HTMLImageElement ? copy : copy.querySelector('img')
  if (image) image.loading = 'eager'
  document.body.append(copy)
  return copy
}

function artworkMotion(reduce: boolean) {
  let origin: (CoverPosition & { viewport?: Element | null; span?: number }) | undefined
  let moving:
    { key: string; target: HTMLElement; visual: HTMLElement; span: number; stop: () => void } | undefined
  function cancel() {
    origin = undefined
    moving?.stop()
  }
  function capture(cover?: HTMLElement | CoverPosition | null) {
    if (reduce || !cover) return cancel()
    if (!(cover instanceof HTMLElement)) {
      cancel()
      origin = cover
      return
    }
    const key = cover.dataset.entityKey
    const active = moving?.target === cover && moving.key === key ? moving : undefined
    // A lifted copy can still be over the other pane when the user reverses.
    // Measure that visible frame before restoring the hidden destination.
    const viewport = cover.closest(scrollSelector)
    const visual = active?.visual ?? cover
    const start = key && coverPosition(visual, key, visual === cover ? viewport : null)
    cancel()
    if (start) origin = { ...start, viewport, span: active?.span }
  }
  function arrive(root: HTMLElement | null, options?: { lift?: boolean; right?: number }) {
    const start = origin
    origin = undefined
    if (moving && (!moving.target.isConnected || moving.target.dataset.entityKey !== moving.key))
      moving.stop()
    if (!start || !root || reduce) return
    const target = root.querySelector<HTMLElement>('[data-entity-key="' + CSS.escape(start.key) + '"]')
    if (!target) return
    const scroll = target.closest<HTMLElement>(scrollSelector)
    const dest = target.getBoundingClientRect()
    if (!visible(dest, scroll)) return
    // Drawers can still be expanding from zero width. Measure their final right edge.
    if (options?.right != null) dest.x += options.right - root.getBoundingClientRect().right
    const r = start.bounds
    const x = r.left - dest.left + (r.width - dest.width) / 2
    const y = r.top - dest.top + (r.height - dest.height) / 2
    const distance = Math.hypot(x, y, r.width - dest.width, r.height - dest.height)
    if (distance < 0.5) return
    // Short reversals should settle faster without compounding on repeated clicks.
    const span = Math.max(start.span ?? 0, distance)
    const duration = Math.max(100, Math.round(385 * Math.sqrt(distance / span)))
    const clip = scroll !== start.viewport ? scroll?.getBoundingClientRect() : undefined
    const lifted =
      options?.lift ||
      (clip && (r.left < clip.left || r.right > clip.right || r.top < clip.top || r.bottom > clip.bottom))
    const visual = lifted ? lift(target, dest) : target
    const frame = target.closest<HTMLElement>('.tile') || target
    const z = frame.style.zIndex
    const opacity = target.style.opacity
    if (lifted) target.style.opacity = '0'
    else frame.style.zIndex = '3'
    // Scale applies to the corners too. Preserve the apparent source radius
    // when a large tile shrinks to a small header or reverses mid-flight.
    const radius = /^\d+(?:\.\d+)?px$/.test(start.radius)
      ? (parseFloat(start.radius) * dest.width) / start.width + 'px'
      : start.radius
    const flight = visual.animate(
      [
        {
          translate: x + 'px ' + y + 'px',
          scale: r.width / dest.width + ' ' + r.height / dest.height,
          transformOrigin: 'center',
          borderRadius: radius
        },
        {
          translate: '0px 0px',
          scale: '1',
          transformOrigin: 'center',
          borderRadius: getComputedStyle(target).borderRadius
        }
      ],
      { id: 'entity-cover', duration, fill: 'both', easing: 'cubic-bezier(.2,.72,.22,1)' }
    )
    const top = scroll?.scrollTop
    const left = scroll?.scrollLeft
    const onScroll = () => {
      if (scroll?.scrollTop !== top || scroll?.scrollLeft !== left) stop()
    }
    const stop = () => {
      if (moving?.stop !== stop) return
      moving = undefined
      observer?.disconnect()
      flight.onfinish = flight.oncancel = null
      flight.cancel()
      if (visual !== target) {
        visual.remove()
        target.style.opacity = opacity
      } else frame.style.zIndex = z
      scroll?.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', stop)
    }
    // Virtual rows may be recycled without a scroll event, e.g. after filtering.
    const observer = lifted
      ? new MutationObserver(() => {
          if (!target.isConnected || target.dataset.entityKey !== start.key) stop()
        })
      : undefined
    if (observer) {
      observer.observe(target, { attributes: true, attributeFilter: ['data-entity-key'] })
      observer.observe(scroll ?? root, { childList: true, subtree: true })
    }
    scroll?.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', stop)
    flight.onfinish = flight.oncancel = stop
    moving = { key: start.key, target, visual, span, stop }
  }
  return { capture, arrive, cancel }
}

// Keep this controller above both views, including while a virtual grid is unmounted.
export function useArtworkMotion(reduce: boolean) {
  const motion = useMemo(() => artworkMotion(reduce), [reduce])
  useLayoutEffect(() => motion.cancel, [motion])
  return motion
}
export type ArtworkMotion = ReturnType<typeof useArtworkMotion>
