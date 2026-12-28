import { useLayoutEffect, useMemo, useState, type RefObject } from 'react'
import { listInsets } from '../../ui/useBrowsePosition'

// Queue rows have a fixed height and only section starts carry an extra
// heading. Keep those offsets, never a measurements array for the entire queue.
export function queueLayout(count: number, height: number, headers: number[], extra: number) {
  function offset(index: number) {
    let lo = 0,
      hi = headers.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (headers[mid] < index) lo = mid + 1
      else hi = mid
    }
    return index * height + lo * extra
  }
  function at(y: number) {
    let lo = 0,
      hi = count
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (offset(mid + 1) <= y) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  function rows(y: number, viewport: number, jumping = false) {
    // Thumb jumps replace a viewport at a time. Keep one neighbour on each
    // side until fine scrolling resumes, instead of decoding ten offscreen
    // covers after every stop. Include the section heading in the bounds.
    const margin = (jumping || y === 0) && viewport > 0 ? 1 : 5
    const start = Math.max(0, at(y) - margin)
    // Keep the initial six rows mounted through the first resize. Grow only
    // if the measured viewport needs more rows, including a spare below it.
    const limit = at(y + viewport) + 1 + margin
    const end = Math.min(count, y === 0 ? Math.max(6, limit) : limit)
    const items = []
    for (let i = start; i < end; i++) items.push({ index: i, start: offset(i), end: offset(i + 1) })
    return items
  }
  return { offset, rows, total: offset(count) }
}

export function useQueueWindow(
  ref: RefObject<HTMLDivElement | null>,
  count: number,
  height: number,
  headings: Map<number, string>,
  extra: number
) {
  const layout = useMemo(
    () => queueLayout(count, height, Array.from(headings.keys()), extra),
    [count, height, headings, extra]
  )
  // Cover the drawer's first paint without forcing synchronous layout.
  // ResizeObserver supplies the actual height, including expanded views.
  // rows() already includes six extra entries. A zero estimate avoids
  // laying out a second viewport before the initial ResizeObserver fires.
  const [box, setBox] = useState({ top: 0, height: 0 })
  const [fast, setFast] = useState(false)
  const [reuse, setReuse] = useState(false)
  function measure() {
    const el = ref.current
    if (!el) return
    const top = el.scrollTop,
      height = el.clientHeight
    setBox((before) => (before.top === top && before.height === height ? before : { top, height }))
  }
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    let previous = 0
    let timer = 0
    function scroll() {
      const top = el!.scrollTop
      // A whole viewport per event only exposes these covers for a frame.
      // Avoid decoding hundreds of throw-away images while dragging the thumb.
      if (Math.abs(top - previous) >= el!.clientHeight || timer) {
        // Keep slots mounted when covers appear at the end of a jump.
        // Resume normal occurrence keys on the next fine scroll.
        setReuse(true)
        setFast(true)
        clearTimeout(timer)
        timer = window.setTimeout(() => {
          timer = 0
          setFast(false)
        }, 75)
      } else setReuse(false)
      previous = top
      measure()
    }
    el.addEventListener('scroll', scroll, { passive: true })
    return () => {
      resize.disconnect()
      clearTimeout(timer)
      el.removeEventListener('scroll', scroll)
    }
  }, [ref])
  function scrollToOffset(y: number) {
    if (!ref.current) return
    ref.current.scrollTop = y
    measure()
  }
  function scrollToIndex(i: number, { align }: { align: 'auto' | 'center' }) {
    const el = ref.current
    if (!el || i < 0 || i >= count) return
    const a = layout.offset(i),
      b = layout.offset(i + 1)
    if (a === 0 && el.scrollTop === 0 && align === 'center') return
    const available = Math.max(b - a, el.clientHeight - listInsets(el).bottom)
    if (align === 'center') scrollToOffset((a + b - available) / 2)
    else if (a < el.scrollTop) scrollToOffset(a)
    else if (b > el.scrollTop + available) scrollToOffset(b - available)
  }
  return {
    fast,
    reuse,
    getTotalSize: () => layout.total,
    getVirtualItems: () =>
      layout.rows(Math.min(box.top, Math.max(0, layout.total - box.height)), box.height, reuse),
    scrollToIndex,
    scrollToOffset
  }
}
