import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { viewId } from '../../../../core/browseMemory'
import { remember as record } from '../../ui/browseMemory'
import { listInsets } from '../../ui/listInsets'
import { readScroll, useWallSnapshot } from './wallMemory'

const regularHeight = 52
const compactHeight = 30

// 虚拟行、键盘定位和拖动共用步长。最矮窗口仍需看见两个相邻的放置目标。
function dimensions(height: number) {
  const compact = height > 0 && height < regularHeight * 2
  return { height, scale: window.devicePixelRatio, compact, rowHeight: compact ? compactHeight : regularHeight, gap: compact ? 1 : 2 }
}

export function useWallIndexViewport(view: RefObject<HTMLDivElement | null>) {
  const [viewport, setViewport] = useState(() => dimensions(0))
  useLayoutEffect(() => {
    const list = view.current!
    const measure = () => {
      const next = dimensions(list.clientHeight)
      setViewport(old => old.height === next.height && old.scale === next.scale ? old : next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [view])
  return viewport
}

type Rows = { key: string }[]
type View = {
  section: string; query: string; entries: Rows; current: string; locate: number
  top: number; bottom: boolean; viewport: ReturnType<typeof dimensions>
}
type Options = Pick<View, 'query' | 'entries' | 'current' | 'locate' | 'viewport'> & {
  view: RefObject<HTMLDivElement | null>
  tab: number
  scope: string
  path: readonly string[]
  remember: boolean
}
type Move = { key: string; from: number; to: number; start?: number; end: number }

function save(view: View) {
  const { section, top, entries, query, current, viewport: { rowHeight: height } } = view
  const i = Math.floor(top / height)
  const row = entries[i]
  if (!row) return
  record('scroll', section + (query ? '.result' : ''), JSON.stringify({
    key: viewId(row.key), i, height, offset: top - i * height, playing: viewId(current),
    bottom: view.bottom ? viewId(entries[entries.length - 1].key) : undefined,
    next: entries[i + 1] && viewId(entries[i + 1].key),
    previous: entries[i - 1] && viewId(entries[i - 1].key)
  }))
}

function restore(view: View, height: number, follow: boolean) {
  const { section, entries, query, current } = view
  const saved = readScroll(section + (query ? '.result' : ''))
  // 旧记录按 52 像素的行高保存。跨密度恢复时保留首行键和行内相对位置。
  const previousHeight = saved?.height === compactHeight ? compactHeight : regularHeight
  if (!saved || typeof saved.key !== 'string' || !Number.isSafeInteger(saved.i) || saved.i < 0 ||
      !Number.isFinite(saved.offset) || saved.offset < 0 || saved.offset >= previousHeight ||
      (follow && saved.playing !== viewId(current))) return
  if (entries.length && saved.bottom === viewId(entries[entries.length - 1].key)) return entries.length * height
  const offset = saved.offset * height / previousHeight
  if (entries[saved.i] && viewId(entries[saved.i].key) === saved.key) return saved.i * height + offset
  let next = -1, previous = -1
  for (let i = 0; i < entries.length; i++) {
    const key = viewId(entries[i].key)
    if (key === saved.key) return i * height + offset
    if (key === saved.next) next = i
    if (key === saved.previous) previous = i
  }
  const neighbour = next >= 0 ? next : previous
  if (neighbour >= 0) return neighbour * height + offset
}

function position(el: HTMLElement) {
  const top = el.scrollTop
  return { top, bottom: top > 0 && el.scrollHeight - el.clientHeight - top <= 1 }
}

export function useWallIndexPosition({ view, entries, scope, path, tab, query, current, viewport, locate, remember }: Options) {
  const { rowHeight } = viewport
  const section = path.length ? scope + '.' + viewId(JSON.stringify(path)) : scope
  const prior = useRef<View | null>(null)
  const drag = useRef<Move | null>(null)
  const holding = useRef(false)
  // 切歌、方向键和键盘排序都要露出行尾拖柄。矮列表已在行内避让回顶键，不再扣高度。
  const reveal = useCallback((index: number) => {
    const el = view.current
    const mark = prior.current
    if (!el || !mark) return
    const top = index * rowHeight
    const bottom = top + rowHeight
    const edge = el.scrollTop + el.clientHeight
    const reserve = el.hasAttribute('data-return-space') && (el.scrollTop > 0 || bottom > edge + 1)
      ? listInsets(el).space : 0
    if (top < el.scrollTop - 1) el.scrollTop = top
    else if (bottom > edge - reserve + 1) el.scrollTop = bottom + reserve - el.clientHeight
    Object.assign(mark, position(el))
  }, [view, rowHeight])
  // 边缘滚动可能早于拖动样式提交，按下时就保存起点。取消时用原视口的锚点换算，避免读到已被缩放截短的偏移。
  function holdPosition() {
    const el = view.current!
    const origin = position(el)
    holding.current = true
    return {
      top: origin.top,
      release(restore: boolean) {
        holding.current = false
        if (restore) el.scrollTop = origin.top
        if (prior.current) Object.assign(prior.current, restore ? origin : position(el))
      }
    }
  }
  function scrolled() {
    const mark = prior.current
    const el = view.current
    // 缩放时 Chromium 会先截短滚动范围，再通知新视口。
    if (!mark || !el || holding.current || mark.top === el.scrollTop ||
        mark.viewport.height !== el.clientHeight || mark.viewport.scale !== window.devicePixelRatio) return
    Object.assign(mark, position(el))
  }
  function moved(key: string, anchor: string, after: boolean, start?: number) {
    const from = entries.findIndex(row => row.key === key)
    const dest = entries.findIndex(row => row.key === anchor)
    const to = dest + Number(after) - Number(from < dest)
    drag.current = from === to ? null : { key, from, to, start, end: view.current!.scrollTop }
  }
  useWallSnapshot(() => {
    if (remember && prior.current) save(prior.current)
  })

  useLayoutEffect(() => {
    const el = view.current!
    const old = prior.current
    const next = { section, query, entries, current, locate, viewport, ...position(el) }
    prior.current = next
    const reset = !old || section !== old.section || query !== old.query
    const locating = locate !== (old?.locate ?? 0)
    const queue = tab === 0 && !query
    const place = (y: number) => {
      el.scrollTop = y
      Object.assign(next, position(el))
    }
    if (reset || locating) {
      drag.current = null
      if (old && remember && (section !== old.section || !old.query)) save(old)
      const saved = remember && !locating ? restore(next, rowHeight, queue) : undefined
      if (saved !== undefined) return place(saved)
      const i = queue ? entries.findIndex(row => row.key === current) : -1
      const count = Math.floor(el.clientHeight / rowHeight)
      place(i < count && !locating ? 0 : Math.max(0, i - Math.floor(count / 2)) * rowHeight)
      if (i >= 0) reveal(i)
      return
    }
    if (old.current !== current) {
      drag.current = null
      const i = queue ? entries.findIndex(row => row.key === current) : -1
      if (i >= 0) return reveal(i)
    }
    if (old.viewport !== viewport && old.entries === entries) {
      if (old.viewport.rowHeight !== rowHeight) drag.current = null
      if (old.bottom) return place(el.scrollHeight)
      return place(old.top * rowHeight / old.viewport.rowHeight)
    }
    if (old.entries === entries) return
    // 撤销和重做回到拖动两端，除非用户另行滚动或期间编辑改变了行。
    const move = drag.current
    if (move && old.entries.length === entries.length) {
      const { key, from, to, start, end } = move
      if (old.entries[from]?.key === key && entries[to]?.key === key) {
        if (start === undefined) return reveal(to)
        if (Math.abs(old.top - start) < 2) return place(end)
        if (Math.abs(old.top - end) < 2) return
      } else if (old.entries[to]?.key === key && entries[from]?.key === key) {
        if (start === undefined) return reveal(from)
        if (Math.abs(old.top - end) < 2) return place(start)
      }
    }
    // 视口上方增删时保持指针下原行，按具体位置跟踪重复歌曲。
    const first = Math.floor(old.top / rowHeight)
    const key = old.entries[first]?.key
    if (key && entries[first]?.key !== key) {
      const i = entries.findIndex(row => row.key === key)
      if (i >= 0) place(old.top + (i - first) * rowHeight)
    }
  }, [view, rowHeight, viewport, entries, section, tab, query, current, locate, remember, reveal])
  return { scrolled, moved, reveal, holdPosition }
}
