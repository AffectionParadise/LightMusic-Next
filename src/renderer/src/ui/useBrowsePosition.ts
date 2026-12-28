import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { viewId } from '../../../core/browseMemory'
import { recall, remember } from './browseMemory'

type Rows = {
  count: number
  id: (i: number) => string
  index: (y: number) => number
  top: (i: number) => number
}
type Paged = { visible: number }
type Mark = { y: number; at?: number; id?: string; delta?: number; visible?: number }
type Tracking = {
  node: HTMLElement
  key: string
  detach: () => void
  layout?: Rows | Paged
  pending?: { y: number; clamped: number; remaining: number }
}
function read(key: string): Mark | undefined {
  try {
    const m = JSON.parse(recall('scroll', key) ?? 'null')
    if (!m || !Number.isFinite(m.y) || m.y < 0 || m.y > 1e8) return
    if (!Number.isSafeInteger(m.at) || m.at < 0 || typeof m.id !== 'string' || !Number.isFinite(m.delta))
      return { y: m.y, visible: Number.isSafeInteger(m.visible) && m.visible > 0 ? m.visible : undefined }
    return m
  } catch { return }
}

// Repaint enough of a fresh response before positioning the scrollbar.
// A saved size never causes a request or asks the renderer for absent rows.
export function restoredBatches(key: string, count: number, size: number) {
  const visible = read(key)?.visible
  return visible && size > 0 ? Math.max(1, Math.ceil(Math.min(visible, count) / size)) : 1
}

export function listRows(count: number, id: Rows['id'], height: number): Rows {
  return { count, id, index: (y) => Math.floor(y / height), top: (i) => i * height }
}

// Virtual jumps need the same bounds as native Tab scrolling. The dock may
// be inside the scroll padding or already outside the list in a short window.
export function listInsets(el: HTMLElement) {
  const style = getComputedStyle(el)
  const top = parseFloat(style.scrollPaddingTop) || 0
  const dock = parseFloat(style.scrollPaddingBottom) || 0
  // Keep room for a whole row when the user combines a short window with
  // high zoom. The same measurement drives the control and the virtual jump.
  const height = el.clientHeight - top - dock
  const [size, space] = height >= 140 ? [40, 60] : height >= 108 ? [32, 40] : [24, 26]
  // Short lists have no end spacer and clamp to their natural scroll range.
  return { top, height, dock, size, space, bottom: dock + space }
}

export function useListViewport() {
  const scroll = useRef<HTMLDivElement>(null)
  const [bounds, setBounds] = useState({ width: 0, top: 0, bottom: 0 })
  const bind = useCallback((el: HTMLDivElement | null) => {
    scroll.current = el
    if (!el) return
    function measure() {
      if (!el?.clientWidth) return
      const { top, bottom } = listInsets(el)
      const width = el.clientWidth
      setBounds(old => old.width === width && old.top === top && old.bottom === bottom ? old : { width, top, bottom })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => {
      observer.disconnect()
      scroll.current = null
    }
  }, [])
  return { scroll, bind, ...bounds }
}

// Native scrolling may outlive a React render. Keep the listener attached to
// the actual node, and never schedule a late scroll on a different page.
export function useBrowsePosition(ref: RefObject<HTMLElement | null>, key: string, layout?: Rows | Paged, selector?: string) {
  const current = useRef<Tracking | undefined>(undefined)
  useLayoutEffect(() => {
    const host = ref.current
    const node = selector ? host?.querySelector<HTMLElement>(selector) : host
    const previous = current.current
    if (previous && previous.node === node && previous.key === key) {
      const pending = previous.pending
      const prior = previous.layout
      if (pending && layout && 'visible' in layout && prior && 'visible' in prior && layout.visible > prior.visible) {
        // The normal lazy loader appended a page. Only continue while the
        // scrollbar is still where the browser clamped it, never after input.
        if (Math.abs(node.scrollTop - pending.clamped) <= 1) {
          node.scrollTop = pending.y
          pending.clamped = node.scrollTop
          if (pending.clamped >= pending.y - 1 || --pending.remaining <= 0) previous.pending = undefined
        } else previous.pending = undefined
      }
      previous.layout = layout
      return
    }
    previous?.detach()
    current.current = undefined
    if (!node || !key) return
    const rows = layout && 'count' in layout ? layout : undefined
    const mark = read(key)
    if (mark) {
      let y = mark.y
      if (rows?.count && mark.at != null && mark.id) {
        const same = (i: number) => viewId(rows.id(i)) === mark.id
        let i = Math.min(mark.at, rows.count - 1)
        if (!same(i)) {
          for (let j = 0; j < rows.count; j++) if (same(j)) { i = j; break }
        }
        y = rows.top(i) + (mark.delta ?? 0)
      }
      node.scrollTop = Math.max(0, y)
    } else if (previous?.node === node && previous.key !== key) node.scrollTop = 0
    let lastY = node.scrollTop
    function capture() {
      const state = current.current
      if (!state || state.node !== node || state.key !== key || !node?.clientHeight) return
      const y = node.scrollTop
      if (state.pending && Math.abs(state.pending.clamped - y) <= 1) return
      state.pending = undefined
      lastY = y
      const data = state.layout
      const next: Mark = { y }
      if (data && 'visible' in data) next.visible = data.visible
      else if (y > 0 && data?.count) {
        const at = Math.max(0, Math.min(data.count - 1, data.index(y)))
        next.at = at
        next.id = viewId(data.id(at))
        next.delta = y - data.top(at)
      }
      remember('scroll', key, y > 0 ? JSON.stringify(next) : '')
    }
    const onExit = () => {
      if (node.scrollTop !== lastY) capture()
    }
    const pending = layout && 'visible' in layout && mark && mark.y > lastY + 1
      ? { y: mark.y, clamped: lastY, remaining: 3 } : undefined
    current.current = { node, key, layout, pending, detach: () => {
      node.removeEventListener('scroll', capture)
      window.removeEventListener('beforeunload', onExit, true)
    } }
    node.addEventListener('scroll', capture, { passive: true })
    // Capture an unreported final scroll before the storage flush listener.
    window.addEventListener('beforeunload', onExit, true)
  })
  useLayoutEffect(() => () => {
    current.current?.detach()
    current.current = undefined
  }, [])
}
