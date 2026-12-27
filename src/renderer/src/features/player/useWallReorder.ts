import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { wallDragTarget, wallEdgeSpeed } from './wallLayout'

type Entry = { key: string; id: string; label: string }
type Reorder = {
  view: RefObject<HTMLDivElement | null>
  cancel: RefObject<(() => boolean) | null>
  enabled: boolean
  entries: Entry[]
  version?: number
  rowHeight: number
  move: (key: string, anchor: string, after: boolean, version?: number, origin?: number) => void
}

// Chromium's native drag can lose drop and dragend when either virtual row
// is recycled. Capture on the stable viewport once a press becomes a drag.
export function useWallReorder({ view, cancel, enabled, entries, version, rowHeight, move }: Reorder) {
  const [source, show] = useState<Entry>()
  const [landing, point] = useState<{ key: string; side: 'before' | 'after' }>()
  const stop = useRef<(() => void) | null>(null)
  const suppress = useRef(false)
  useLayoutEffect(() => {
    cancel.current = () => {
      if (!stop.current) return false
      stop.current()
      return true
    }
    return () => {
      cancel.current = null
      stop.current?.()
    }
  }, [cancel, enabled, version])

  function press(e: PointerEvent<HTMLButtonElement>, index: number) {
    if (!e.isPrimary || e.button !== 0) return
    stop.current?.()
    suppress.current = false
    if (!enabled) return
    if (e.pointerType === 'touch' && !(e.target as Element).closest('.wall-grip')) return
    const owner = view.current?.closest<HTMLElement>('.wall-index')
    if (!view.current || !owner) return
    const el = view.current
    const root = owner
    e.preventDefault()
    const { pointerId, clientX: fromX, clientY: fromY } = e
    const item = entries[index]
    const origin = el.scrollTop
    let active = false, frame = 0, previous = 0, remainder = 0
    let x = fromX, y = fromY
    let hit: ReturnType<typeof wallDragTarget>
    const listeners = new AbortController()
    const options = { capture: true, signal: listeners.signal }

    function update(ms: number) {
      const box = el.getBoundingClientRect()
      const offset = y - box.top
      const inside = x >= box.left && x < box.right && offset >= 0 && offset < box.height
      const speed = inside ? wallEdgeSpeed(offset, box.height) : 0
      if (!speed || speed * remainder < 0) remainder = 0
      if (ms && speed) {
        // Keep fractional travel at high refresh rates and fractional DPI.
        const before = el.scrollTop
        const step = speed * ms / 1000 + remainder
        el.scrollTop = before + step
        const actual = el.scrollTop - before
        remainder = Math.abs(step - actual) < 1 ? step - actual : 0
      }
      const next = inside ? wallDragTarget(el.scrollTop + offset, entries.length, rowHeight) : undefined
      const target = next?.index === index ? undefined : next
      if (target?.index !== hit?.index || target?.after !== hit?.after) {
        hit = target
        point(hit && { key: entries[hit.index].key, side: hit.after ? 'after' : 'before' })
      }
      if (hit) {
        const start = hit.index * rowHeight - el.scrollTop
        const seam = hit.after ? rowHeight - 2 : 0
        const line = Math.max(-start, Math.min(box.height - start - 2, seam))
        el.style.setProperty('--wall-drop', line + 'px')
      }
      const top = Math.min(box.height, Math.max(0, offset)) + box.top - root.getBoundingClientRect().top
      root.style.setProperty('--drag-y', top + 'px')
      return !!speed && (speed < 0 ? el.scrollTop > 0 : el.scrollTop < el.scrollHeight - el.clientHeight - .5)
    }

    function tick(time: number) {
      frame = 0
      const keep = update(Math.max(0, Math.min(40, time - previous)))
      previous = time
      if (keep) frame = requestAnimationFrame(tick)
    }
    function position() {
      if (!active) return
      if (update(0)) {
        if (!frame) {
          previous = performance.now()
          frame = requestAnimationFrame(tick)
        }
      } else {
        cancelAnimationFrame(frame)
        frame = 0
      }
    }
    function finish(commit = false) {
      stop.current = null
      listeners.abort()
      cancelAnimationFrame(frame)
      // Escape can cancel a press before capture. Chromium still sends
      // a click on release if the pointer is over the original button.
      if (!commit) suppress.current = true
      if (!active) return
      const target = commit && hit
      if (!target) el.scrollTop = origin
      if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId)
      el.style.removeProperty('--wall-drop')
      show(undefined)
      point(undefined)
      if (target) move(item.key, entries[target.index].key, target.after, version, origin)
    }
    const abort = () => finish()
    stop.current = abort
    window.addEventListener('pointermove', event => {
      if (event.pointerId !== pointerId) return
      if (!(event.buttons & 1)) return abort()
      x = event.clientX
      y = event.clientY
      if (!active) {
        if (Math.hypot(x - fromX, y - fromY) < 5) return
        active = true
        suppress.current = true
        el.setPointerCapture(pointerId)
        show(item)
        el.focus({ preventScroll: true })
      }
      position()
    }, options)
    window.addEventListener('pointerup', event => {
      if (event.pointerId !== pointerId) return
      if (active) {
        x = event.clientX
        y = event.clientY
        update(0)
      }
      finish(true)
    }, options)
    window.addEventListener('pointercancel', event => {
      if (event.pointerId === pointerId) abort()
    }, options)
    el.addEventListener('lostpointercapture', event => {
      if (event.pointerId === pointerId && event.target === el) abort()
    }, options)
    window.addEventListener('blur', abort, { signal: listeners.signal })
    document.addEventListener('visibilitychange', abort, options)
    el.addEventListener('scroll', position, options)
  }
  return { source, landing, press, suppress }
}
