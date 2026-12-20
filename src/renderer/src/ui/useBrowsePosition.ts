import { useLayoutEffect, useRef, type RefObject } from 'react'
import { viewId } from '../../../core/browseMemory'
import { recall, remember } from './browseMemory'

type Rows = {
  count: number
  id: (i: number) => string
  index: (y: number) => number
  top: (i: number) => number
}
type Mark = { y: number; at?: number; id?: string; delta?: number }
function read(key: string): Mark | undefined {
  try {
    const m = JSON.parse(recall('scroll', key) ?? 'null')
    if (!m || !Number.isFinite(m.y) || m.y < 0 || m.y > 1e8) return
    if (!Number.isSafeInteger(m.at) || m.at < 0 || typeof m.id !== 'string' || !Number.isFinite(m.delta))
      return { y: m.y }
    return m
  } catch { return }
}

export function listRows(count: number, id: Rows['id'], height: number): Rows {
  return { count, id, index: (y) => Math.floor(y / height), top: (i) => i * height }
}

// Native scrolling may outlive a React render. Keep the listener attached to
// the actual node, and never schedule a late scroll on a different page.
export function useBrowsePosition(ref: RefObject<HTMLElement | null>, key: string, rows?: Rows, selector?: string) {
  const current = useRef<{ node: HTMLElement; key: string; detach: () => void; rows?: Rows } | undefined>(undefined)
  useLayoutEffect(() => {
    const host = ref.current
    const node = selector ? host?.querySelector<HTMLElement>(selector) : host
    const previous = current.current
    if (previous && previous.node === node && previous.key === key) {
      previous.rows = rows
      return
    }
    previous?.detach()
    current.current = undefined
    if (!node || !key) return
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
    function capture() {
      const state = current.current
      if (!state || state.node !== node || state.key !== key || !node?.clientHeight) return
      const y = node.scrollTop
      const data = state.rows
      const next: Mark = { y }
      if (y > 0 && data?.count) {
        const at = Math.max(0, Math.min(data.count - 1, data.index(y)))
        next.at = at
        next.id = viewId(data.id(at))
        next.delta = y - data.top(at)
      }
      remember('scroll', key, y > 0 ? JSON.stringify(next) : '')
    }
    current.current = { node, key, rows, detach: () => node.removeEventListener('scroll', capture) }
    node.addEventListener('scroll', capture, { passive: true })
  })
  useLayoutEffect(() => () => {
    current.current?.detach()
    current.current = undefined
  }, [])
}
