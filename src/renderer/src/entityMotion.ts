import { useLayoutEffect, useRef, type RefObject } from 'react'

type CoverPosition = { key: string; bounds: DOMRect; radius: string }
// Read the outgoing card while it still exists, then animate the actual
// destination image after scroll restoration. No detached layer to clean up.
export function useEntityMotion(
  view: RefObject<HTMLDivElement | null>,
  page: { y: number } | undefined,
  reduce: boolean
) {
  const origin = useRef<CoverPosition | null>(null)
  const moving = useRef<Animation | null>(null)
  useLayoutEffect(() => () => moving.current?.cancel(), [])
  function capture(image?: HTMLImageElement | null) {
    const key = image?.dataset.entityKey
    const bounds = image?.getBoundingClientRect()
    const viewport = view.current?.getBoundingClientRect()
    origin.current =
      !reduce &&
      key &&
      bounds?.width &&
      viewport &&
      bounds.bottom > viewport.top &&
      bounds.top < viewport.bottom
        ? { key, bounds, radius: getComputedStyle(image!).borderRadius }
        : null
  }
  useLayoutEffect(() => {
    const root = view.current
    if (!root) return
    root.scrollTop = page?.y || 0
    const start = origin.current
    origin.current = null
    if (reduce) moving.current?.cancel()
    if (!start || reduce) return
    moving.current?.cancel()
    const target = root.querySelector<HTMLImageElement>(
      'img[data-entity-key="' + CSS.escape(start.key) + '"]'
    )
    if (!target) return
    const dest = target.getBoundingClientRect()
    if (!dest.width || !dest.height) return
    const r = start.bounds
    const x = r.left - dest.left + (r.width - dest.width) / 2
    const y = r.top - dest.top + (r.height - dest.height) / 2
    const frame = target.closest<HTMLElement>('.tile') || target
    const cleanup = () => {
      frame.style.removeProperty('z-index')
      root.removeEventListener('scroll', stop)
    }
    frame.style.zIndex = '3'
    const flight = target.animate(
      [
        {
          translate: x + 'px ' + y + 'px',
          scale: r.width / dest.width + ' ' + r.height / dest.height,
          borderRadius: start.radius
        },
        { translate: '0px 0px', scale: '1', borderRadius: getComputedStyle(target).borderRadius }
      ],
      { duration: 385, easing: 'cubic-bezier(.2,.72,.22,1)' }
    )
    const top = root.scrollTop
    const stop = () => {
      if (root.scrollTop !== top) flight.cancel()
    }
    root.addEventListener('scroll', stop, { passive: true })
    flight.onfinish = flight.oncancel = cleanup
    moving.current = flight
  }, [page, reduce, view])
  return capture
}
