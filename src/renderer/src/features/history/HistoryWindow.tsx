import { ListViewport } from '../../ui/ListViewport'
import { memo, type ReactElement, type RefObject, useLayoutEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { historyLayout } from '../../../../core/historyLayout'
import { type HistoryFilter } from '../../../../core/historyView'
import type { HistoryMemory } from './useHistoryMemory'

export type Layout = ReturnType<typeof historyLayout>
type WindowItem = { index: number; size: number; start: number; sticky: boolean }
type Draw = (item: WindowItem) => ReactElement
const WindowRow = memo(function WindowRow({ draw, ...item }: WindowItem & { draw: Draw }) {
  return draw(item)
})

export function HistoryWindow({
  en,
  scroll,
  focusTarget,
  layout,
  memory,
  draw,
  identity,
  view
}: {
  en: boolean
  scroll: RefObject<HTMLDivElement | null>
  focusTarget: RefObject<string | undefined>
  layout: Layout
  memory: HistoryMemory
  draw: Draw
  identity: (index: number) => string
  view: HistoryFilter['view']
}) {
  const [range, setRange] = useState(() => layout.windowAt(memory.top, 0))
  useLayoutEffect(() => {
    if (!focusTarget.current) return
    const el = scroll.current?.querySelector<HTMLElement>(focusTarget.current)
    if (el) {
      el.focus({ preventScroll: true })
      focusTarget.current = undefined
    }
  })
  useLayoutEffect(() => {
    const el = scroll.current
    if (!el) return
    let size = el.clientHeight
    let current: ReturnType<Layout['windowAt']> | undefined
    function update(event?: Event) {
      if (!el) return
      memory.top = el.scrollTop
      const next = layout.windowAt(memory.top, size)
      if (
        current &&
        next.first === current.first &&
        next.end === current.end &&
        next.sticky === current.sticky
      )
        return
      current = next
      if (event) flushSync(() => setRange(next))
      else setRange(next)
    }
    el.scrollTop = memory.top
    update()
    const observer = new ResizeObserver(() => {
      size = el.clientHeight
      update()
    })
    observer.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    return () => {
      el.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [layout, memory, scroll])
  const { first, end, sticky } = range
  const items: ReactElement[] = []
  function add(index: number) {
    if (index >= layout.offsets.length - 1) return
    const top = layout.offsets[index]
    items.push(
      <WindowRow
        key={identity(index)}
        draw={draw}
        index={index}
        size={layout.offsets[index + 1] - top}
        start={top}
        sticky={index === sticky}
      />
    )
  }
  if (sticky >= 0 && sticky < first) add(sticky)
  for (let i = first; i < end; i++) add(i)
  return (
    <ListViewport en={en} className="hist-scroll" ref={scroll} data-cover-viewport="">
      <div className="hist-lines" key={view} style={{ height: layout.height }}>
        {items}
      </div>
    </ListViewport>
  )
}
