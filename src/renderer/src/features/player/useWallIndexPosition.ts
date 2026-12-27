import { useLayoutEffect, useRef, type RefObject } from 'react'
import { viewId } from '../../../../core/browseMemory'
import { remember as record } from '../../ui/browseMemory'
import { readScroll, useWallSnapshot } from './wallMemory'

type Rows = { key: string }[]
type View = { section: string; query: string; entries: Rows; current: string; top: number; locate: number }
type Options = Pick<View, 'query' | 'entries' | 'current' | 'locate'> & {
  view: RefObject<HTMLDivElement | null>
  tab: number
  scope: string
  path: readonly string[]
  remember: boolean
  rowHeight: number
}
type Move = { key: string; from: number; to: number; start?: number; end: number }

function save(view: View, height: number) {
  const { section, top, entries, query, current } = view
  const i = Math.floor(top / height)
  const row = entries[i]
  if (!row) return
  record('scroll', section + (query ? '.result' : ''), JSON.stringify({
    key: viewId(row.key), i, offset: top - i * height, playing: viewId(current),
    next: entries[i + 1] && viewId(entries[i + 1].key),
    previous: entries[i - 1] && viewId(entries[i - 1].key)
  }))
}

function restore(view: View, height: number, follow: boolean) {
  const { section, entries, query, current } = view
  const saved = readScroll(section + (query ? '.result' : ''))
  if (!saved || typeof saved.key !== 'string' || !Number.isSafeInteger(saved.i) || saved.i < 0 ||
      !Number.isFinite(saved.offset) || saved.offset < 0 || saved.offset >= height ||
      (follow && saved.playing !== viewId(current))) return
  if (entries[saved.i] && viewId(entries[saved.i].key) === saved.key) return saved.i * height + saved.offset
  let next = -1, previous = -1
  for (let i = 0; i < entries.length; i++) {
    const key = viewId(entries[i].key)
    if (key === saved.key) return i * height + saved.offset
    if (key === saved.next) next = i
    if (key === saved.previous) previous = i
  }
  const neighbour = next >= 0 ? next : previous
  if (neighbour >= 0) return neighbour * height + saved.offset
}

export function useWallIndexPosition({ view, entries, scope, path, tab, query, current, rowHeight, locate, remember }: Options) {
  const section = path.length ? scope + '.' + viewId(JSON.stringify(path)) : scope
  const prior = useRef<View | null>(null)
  const drag = useRef<Move | null>(null)
  function scrolled() {
    if (prior.current && view.current) prior.current.top = view.current.scrollTop
  }
  function moved(key: string, anchor: string, after: boolean, start?: number) {
    const from = entries.findIndex(row => row.key === key)
    const dest = entries.findIndex(row => row.key === anchor)
    const to = dest + Number(after) - Number(from < dest)
    drag.current = from === to ? null : { key, from, to, start, end: view.current!.scrollTop }
  }
  useWallSnapshot(() => {
    if (remember && prior.current) save(prior.current, rowHeight)
  })

  useLayoutEffect(() => {
    const el = view.current!
    const old = prior.current
    const next = { section, query, entries, current, locate, top: el.scrollTop }
    prior.current = next
    const reset = !old || section !== old.section || query !== old.query
    const locating = locate !== (old?.locate ?? 0)
    const queue = tab === 0 && !query
    const visible = (index: number, top: number) =>
      index >= 0 && index * rowHeight >= top - 1 && (index + 1) * rowHeight <= top + el.clientHeight + 1
    const place = (y: number) => {
      el.scrollTop = y
      next.top = el.scrollTop
    }
    const reveal = (i: number) => {
      if (!visible(i, el.scrollTop)) {
        const top = i * rowHeight
        place(top < el.scrollTop ? top : top + rowHeight - el.clientHeight)
      }
    }
    if (reset || locating) {
      drag.current = null
      if (old && remember && (section !== old.section || !old.query)) save(old, rowHeight)
      const saved = remember && !locating ? restore(next, rowHeight, queue) : undefined
      if (saved !== undefined) return place(saved)
      const i = queue ? entries.findIndex(row => row.key === current) : -1
      const count = Math.floor(el.clientHeight / rowHeight)
      return place(i < count && !locating ? 0 : Math.max(0, i - Math.floor(count / 2)) * rowHeight)
    }
    if (old.current !== current) {
      drag.current = null
      const i = queue ? entries.findIndex(row => row.key === current) : -1
      if (i >= 0) return reveal(i)
    }
    if (old.entries === entries) return
    // Undo and redo should return to the two ends of this drag, unless
    // the user scrolled elsewhere or an intervening edit changed the rows.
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
    // Insertion or deletion above the viewport must not replace the row
    // under the pointer. Track the occurrence, including duplicate songs.
    const first = Math.floor(old.top / rowHeight)
    const key = old.entries[first]?.key
    if (key && entries[first]?.key !== key) {
      const i = entries.findIndex(row => row.key === key)
      if (i >= 0) place(old.top + (i - first) * rowHeight)
    }
  }, [view, rowHeight, entries, section, tab, query, current, locate, remember])
  return { scrolled, moved }
}
