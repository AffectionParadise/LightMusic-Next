import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { wallDragTarget, wallEdgeSpeed } from './wallLayout'
import type { useWallIndexViewport } from './useWallIndexPosition'

type Entry = { key: string; id: string; label: string }
type Reorder = {
  view: RefObject<HTMLDivElement | null>
  cancel: RefObject<(() => boolean) | null>
  enabled: boolean
  entries: Entry[]
  version?: number
  viewport: ReturnType<typeof useWallIndexViewport>
  holdPosition: () => { top: number; release: (restore: boolean) => void }
  move: (key: string, anchor: string, after: boolean, version?: number, origin?: number) => void
}

// 虚拟行回收可能使 Chromium 原生拖动丢失放下和结束事件。按下转为拖动时由稳定视口捕获指针。
export function useWallReorder({ view, cancel, enabled, entries, version, viewport, holdPosition, move }: Reorder) {
  const { rowHeight, gap } = viewport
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
  }, [cancel, enabled, version, viewport])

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
    const origin = holdPosition()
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
        // 高刷新率和分数缩放下保留小数位移。
        const before = el.scrollTop
        const step = speed * ms / 1000 + remainder
        el.scrollTop = before + step
        const actual = el.scrollTop - before
        remainder = Math.abs(step - actual) < 1 ? step - actual : 0
      }
      const next = inside ? wallDragTarget(el.scrollTop + offset, entries.length, rowHeight, gap) : undefined
      const target = next?.index === index ? undefined : next
      if (target?.index !== hit?.index || target?.after !== hit?.after) {
        hit = target
        point(hit && { key: entries[hit.index].key, side: hit.after ? 'after' : 'before' })
      }
      if (hit) {
        const start = hit.index * rowHeight - el.scrollTop
        const seam = hit.after ? rowHeight - gap : 0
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
      // Esc 可在捕获前取消按下，若松开时指针仍在原按钮上，Chromium 仍会发送点击。
      if (!commit) suppress.current = true
      const target = commit && hit
      origin.release(active && !target)
      if (!active) return
      if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId)
      el.style.removeProperty('--wall-drop')
      show(undefined)
      point(undefined)
      if (target) move(item.key, entries[target.index].key, target.after, version, origin.top)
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
