import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import { viewId } from '../../../../core/browseMemory'
import { historyLayout, headingHeight } from '../../../../core/historyLayout'
import { historyLines, type HistoryFilter, type HistoryIndex, type HistoryRow } from '../../../../core/historyView'
import { isoDay } from '../../../../core/listeningRange'
import { listInsets, useBrowsePosition } from '../../ui/useBrowsePosition'
import type { HistoryMemory } from './useHistoryMemory'
import type { Layout } from './HistoryWindow'
import { rowKey } from './useHistoryActions'

type Viewport = {
  rows: HistoryRow[]
  f: HistoryFilter
  data: HistoryIndex
  memory: HistoryMemory
  reset: number
  gather: boolean
  repeatMinutes: number
  reduced: boolean
  now?: string
  locate: Ref<(key: string) => void>
}

// 维护同一组虚拟行的折叠、定位、滚动锚点与焦点恢复。
export function useHistoryViewport({ rows, f, data, memory, reset, gather, repeatMinutes, reduced, now, locate }: Viewport) {
  const timeline = f.view === 'timeline'
  const [folded, fold] = useState(() => memory.folded ?? new Set<string>())
  const previousReset = useRef(reset)
  useLayoutEffect(() => {
    if (previousReset.current !== reset) {
      if (folded.size) fold(new Set())
      previousReset.current = reset
    }
  }, [reset])
  const lines = useMemo(
    () =>
      historyLines(
        rows,
        timeline,
        folded,
        gather,
        f.sessions ? data.sessionKeys : undefined,
        data.ordinal,
        data.dates,
        repeatMinutes
      ),
    [rows, timeline, folded, gather, repeatMinutes, f.sessions, data.sessionKeys, data.ordinal, data.dates]
  )
  const scroll = useRef<HTMLDivElement>(null),
    last = useRef<string | undefined>(undefined)
  const focusTarget = useRef<string | undefined>(undefined)
  function focusWhenMounted(selector: string) {
    const node = scroll.current?.querySelector<HTMLElement>(selector)
    focusTarget.current = node ? undefined : selector
    node?.focus({ preventScroll: true })
  }
  const layout = useMemo(() => historyLayout(lines), [lines])
  const months = useMemo(() => {
    const starts = new Map<string, number>()
    if (!f.sessions)
      for (const index of layout.heads) {
        const day = lines[index].day!
        if (day < 0) continue
        const label = isoDay(day).slice(0, 7)
        if (!starts.has(label)) starts.set(label, index)
      }
    return Array.from(starts)
  }, [layout, lines, f.sessions])
  const anchor = useRef<{ lines: typeof lines; layout: Layout; reset: number } | undefined>(undefined)
  useLayoutEffect(() => {
    const prior = anchor.current
    anchor.current = { lines, layout, reset }
    const el = scroll.current
    if (!el || !prior) return
    if (prior.reset !== reset) {
      el.scrollTop = 0
      last.current = undefined
      focusTarget.current = undefined
    } else if (prior.lines !== lines && el.scrollTop > headingHeight) {
      let i = prior.layout.indexAt(el.scrollTop + headingHeight)
      while (prior.lines[i]?.day !== undefined) i++
      if (!prior.lines[i]) return
      const key = rowKey(prior.lines[i].rows[0], f.view)
      // 重播锚点曲目可能使其移到列表开头，视口留在原处。
      if (f.view !== 'timeline' && key === now) return
      const match = (j: number) =>
        lines[j]?.day === undefined && !!lines[j] && rowKey(lines[j].rows[0], f.view) === key
      let j = match(i) ? i : lines.findIndex((_, index) => match(index))
      // 延长合并间隔后原行可能已折入前一组，锚定包含它的组，不能误选日期标题。
      if (j < 0 && f.view === 'timeline' && gather)
        j = lines.findIndex(line => line.group && line.rows.some(row => row.key === key))
      if (j >= 0) el.scrollTop += layout.offsets[j] - prior.layout.offsets[i]
    }
  }, [lines, layout, reset, f.view, now, gather])
  const browseKey = 'history.' + f.view + '.' + viewId(JSON.stringify([f.range, f.sessions, f.sort]))
  useBrowsePosition(scroll, lines.length && !f.reportOnly && !f.search ? browseKey : '', {
    count: lines.length, index: (y) => layout.indexAt(y), top: (i) => layout.offsets[i],
    id: (i) => lines[i].day !== undefined ? lines[i].key : rowKey(lines[i].rows[0], f.view)
  })
  function scrollTo(index: number, center = false) {
    const el = scroll.current
    if (!el) return
    el.scrollIntoView({ block: 'end' })
    const header = timeline ? headingHeight : 0
    const start = layout.offsets[index],
      end = layout.offsets[index + 1]
    // 矮窗口中先保证吸顶日期和焦点行能完整显示，避免回顶留白把首行或末行推到上边界之外。
    const height = Math.max(header + end - start, el.clientHeight - listInsets(el).bottom)
    if (center) el.scrollTop = (start + end - height - header) / 2
    else if (start < el.scrollTop + header) el.scrollTop = start - header
    else if (end > el.scrollTop + height) el.scrollTop = end - height
  }
  // 聚焦虚拟行前仅展开匹配的日期或会话。
  const [target, seek] = useState<string>()
  useImperativeHandle(locate, () => (key) => {
    const closed = lines.find(
      (line) => line.day !== undefined && folded.has(line.key) && line.rows.some((row) => row.key === key)
    )
    if (closed) toggle(closed.key)
    seek(key)
  })
  useLayoutEffect(() => {
    if (!target) return
    const index = lines.findIndex((line) => line.day === undefined && line.rows[0].key === target)
    if (index === -1) {
      // 展开日期后，目标可能仍收在连续重播组中。仅展开包含该记录的组。
      const group = lines.find((line) => line.group && !folded.has(line.group) &&
        line.rows.some((row) => row.key === target))?.group
      if (group) toggle(group)
      else seek(undefined)
      return
    }
    scrollTo(index, true)
    focusWhenMounted('[data-line="' + index + '"]')
    seek(undefined)
  }, [target, lines, layout])
  // 主动折叠时只测量已挂载行，滚动和播放时钟不触发测量。
  const positions = useRef<Map<HTMLElement, number> | undefined>(undefined)
  const visibleRows = () =>
    Array.from(
      scroll.current?.querySelectorAll<HTMLElement>('.hist-row,.hist-day:not([data-sticky=true])') ?? []
    )
  useLayoutEffect(() => {
    const before = positions.current
    positions.current = undefined
    if (!before || reduced) return
    const moves = visibleRows().map((el) => ({
      el,
      from: before.get(el),
      top: el.getBoundingClientRect().top
    }))
    const animations: Animation[] = []
    for (const { el, from, top } of moves) {
      const dy = from === undefined ? -8 : Math.max(-48, Math.min(48, from - top))
      if (!dy) continue
      animations.push(
        el.animate(
          [
            { transform: 'translateY(' + dy + 'px)', opacity: from === undefined ? 0 : 0.7 },
            { transform: 'none', opacity: 1 }
          ],
          { duration: 220, easing: 'cubic-bezier(.2,.75,.2,1)' }
        )
      )
    }
    return () => animations.forEach((a) => a.cancel())
  }, [folded, reduced])
  function toggle(key: string) {
    if (!reduced)
      positions.current = new Map(visibleRows().map((el) => [el, el.getBoundingClientRect().top]))
    const next = new Set(folded)
    if (!next.delete(key)) next.add(key)
    memory.folded = next
    fold(next)
  }
  return { folded, lines, scroll, last, focusTarget, focusWhenMounted, layout, months, scrollTo, toggle }
}
