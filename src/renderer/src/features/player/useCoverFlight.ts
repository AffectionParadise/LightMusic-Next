import { useWallMorph } from './useWallMorph'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { wallCursorAfterEdit, wallIndexOf, wallNearestRow, wallScrollAfterResize, type WallEntry, type WallPosition, type wallLayout } from './wallLayout'
import { readPosition, savePosition, useWallSnapshot, wallKey } from './wallMemory'

type WallView = {
  columns: number; stride: number; height: number; offset: number; period: number
  layout: ReturnType<typeof wallLayout>
}
type FollowOptions = WallView & {
  width: number; gap: number; now: number; current: string
  collection: string; query: string; limited: boolean
  items: WallEntry[]
  follow: boolean; reduce: boolean; locate: number
}

function bookmark(items: FollowOptions['items'], cursor: number, view: WallView & {end: number}, y: number) {
  if (!items[cursor]) return
  const row = y / view.stride % Math.max(1, view.period)
  const first = view.layout.before(Math.floor(row) * view.columns)
  return { cursor: items[cursor], top: items[first] ?? items[cursor], fraction: row % 1,
    next: items[cursor + 1], previous: items[cursor - 1], below: items[first + 1],
    bottom: !view.offset && view.end > 0 && view.end - y < 1 }
}

// Keep the original row until the user scrolls. Rounding the first item into
// each successive grid loses a few songs every time the column count changes.
export function useCoverFollow(viewport: RefObject<HTMLDivElement | null>, {
  width, height, columns, stride, gap, layout, offset, period, now, current, items,
  query, limited, collection, reduce, locate, follow
}: FollowOptions) {
  useWallMorph(viewport,collection,reduce)
  const [cursor, focus] = useState(Math.max(now, 0))
  const previous = useRef<{
    view: WallView & {end: number}; current: string; items: FollowOptions['items']
    query: string; limited: boolean; locate: number
  } | null>(null)
  const origin = useRef<{ view: WallView & { end: number }; top: number } | null>(null)
  const resume = useRef(new Map<boolean, WallPosition & { origin: typeof origin.current }>())
  const last = useRef(0)
  const frame = useRef(0)
  const selection = useRef(cursor)
  useLayoutEffect(() => { selection.current = cursor }, [cursor])
  useWallSnapshot(() => {
    const state = previous.current
    if (!state) return
    const key = wallKey(collection)
    // Read the destination before cleanup cancels a follow animation.
    // A manual scroll clears it, so the user's position still wins.
    const target = viewport.current?.dataset.following
    const displayed = bookmark(state.items, target ? now : selection.current, state.view,
      target ? Number(target) : last.current)
    if (state.query) {
      savePosition(key + '.result', displayed, state.current)
      const unfiltered = resume.current.get(state.limited)
      if (unfiltered) savePosition(key, unfiltered, state.current)
    } else savePosition(key, displayed, state.current)
  })
  function interrupt() {
    cancelAnimationFrame(frame.current)
    if (viewport.current) delete viewport.current.dataset.following
  }
  useLayoutEffect(() => {
    const el = viewport.current!
    const remember = () => {
      const view = previous.current?.view
      if (view && Math.abs(el.scrollTop - last.current) > .5) {
        last.current = el.scrollTop
        origin.current = { view, top: el.scrollTop }
      }
    }
    el.addEventListener('scroll', remember)
    return () => {
      el.removeEventListener('scroll', remember)
      interrupt()
    }
  }, [viewport])

  useLayoutEffect(() => {
    const el = viewport.current
    if (!el || !width) return
    const old = previous.current
    const view = { columns, stride, height, offset, period, layout, end: Math.max(0, el.scrollHeight - el.clientHeight) }
    previous.current = { view, current, items, query, limited, locate }
    const changed = old && old.current !== current
    const locating = old && old.locate !== locate
    const scope = old && (old.query !== query || old.limited !== limited)
    const resizing = old && (old.view.layout !== layout || old.view.height !== height ||
      old.view.stride !== stride || old.view.offset !== offset)
    const moving = old && old.items !== items && !scope &&
      (old.items.length !== items.length || old.items.some((item, i) =>
        item.key !== items[i].key || item.id !== items[i].id))
    const traveling = el.dataset.following !== undefined
    if (old && !resizing && !scope && !changed && !locating && !moving && !(traveling && (reduce || !follow))) return
    interrupt()
    // A filter or a radio cutoff may shrink the spacer to zero before this
    // effect runs. Use the last observed offset, never the clamped scrollTop.
    if (scope && !old.query) {
      const base = origin.current
      const saved = bookmark(old.items, selection.current, base?.view ?? old.view, base?.top ?? last.current)
      if (saved) resume.current.set(old.limited, { ...saved, origin: base })
    }
    if (locating || (changed && follow)) resume.current.clear()
    const key = wallKey(collection)
    const playing = follow && !collection ? current : undefined
    const remembered = !old && readPosition(key, playing)
    if (remembered && query) resume.current.set(limited, { ...remembered, origin: null })
    const local = !query && scope && resume.current.get(limited)
    const saved = local || (query ? !old && readPosition(key + '.result', playing) : remembered)
    // A queue edit can happen while the whole picker is closed. Never
    // match another occurrence by song id if the original was removed.
    let restored = saved ? wallIndexOf(items, saved.cursor, collection) : -1
    if (saved && !collection && restored < 0) {
      if (saved.next) restored = wallIndexOf(items, saved.next, collection)
      if (restored < 0 && saved.previous) restored = wallIndexOf(items, saved.previous, collection)
    }
    const seek = locating || (changed && follow && now >= 0)
    const place = (top: number, preserve = false) => {
      el.scrollTop = top
      last.current = el.scrollTop
      if (!preserve) origin.current = { view, top: last.current }
    }
    if (!old || scope || (changed && now >= 0) || locating || moving) {
      const index = moving && !changed ? wallCursorAfterEdit(old.items, items, selection.current, collection) : -1
      focus(restored >= 0 ? restored : !locating && index >= 0 ? index : Math.max(now, 0))
    }
    if (saved && restored >= 0) {
      let first = wallIndexOf(items, saved.top, collection)
      if (first < 0 && !collection && saved.below) first = wallIndexOf(items, saved.below, collection)
      if (local && local.origin && first >= 0) {
        const base = local.origin
        const row = Math.floor(base.top / base.view.stride) % base.view.period
        if (base.view.layout.before(row * base.view.columns) === first && base.view.period === base.view.layout.row(items.length - 1) + 1) {
          origin.current = base
          place(wallScrollAfterResize(base.view, view, base.top, follow ? now : undefined), true)
          return
        }
      }
      place(saved.bottom && !offset ? view.end :
        (offset + (first < 0 ? layout.row(restored) : layout.row(first) + saved.fraction)) * stride)
      return
    }
    if (old && !scope && !seek && !(traveling && follow)) {
      if (!moving && !resizing) return
      const base = origin.current ?? { view: old.view, top: last.current }
      const entry = moving && bookmark(old.items, selection.current, old.view, last.current)
      const first = entry ? wallIndexOf(items, entry.top, collection) : -1
      const y = moving ? wallScrollAfterResize(old.view, view, last.current, undefined, first < 0 ? undefined : first)
        : wallScrollAfterResize(base.view, view, base.top, follow ? now : undefined)
      place(y, !moving)
      return
    }
    const row = offset + layout.row(Math.max(0, now))
    const dest = offset && old && !scope && !resizing
      ? wallNearestRow(row, (el.scrollTop + height / 2) / stride - .5, period) : row
    const center = gap + dest * stride + (stride - gap) / 2
    const end = Math.max(0, Math.min(center - el.clientHeight / 2, view.end))
    if (!old || scope || resizing || reduce || now < 0) {
      place(end)
      return
    }
    const start = el.scrollTop
    const delta = end - start
    if (Math.abs(delta) < 1) return place(end)
    const duration = Math.min(410, 230 + Math.abs(delta) * 0.28)
    const time = performance.now()
    el.dataset.following = String(end)
    let expected = start
    const move = (stamp: number) => {
      if (Math.abs(el.scrollTop - expected) > 1) return interrupt()
      const t = Math.max(0, Math.min(1, (stamp - time) / duration))
      place(start + delta * (1 - (1 - t) ** 3))
      expected = last.current
      if (t < 1) frame.current = requestAnimationFrame(move)
      else delete el.dataset.following
    }
    frame.current = requestAnimationFrame(move)
  }, [viewport, width, height, columns, stride, gap, layout, offset, period, now, current, items,
    query, limited, collection, reduce, locate, follow])

  return { cursor, focus, interrupt }
}

// The queue can contain the same recording more than once. Track the queue
// entry across song changes, and only use the recording ID in a library list.
export function useCoverFlight(entry: string, id: string | undefined, reduce: boolean) {
  const hero = useRef<HTMLDivElement>(null)
  const lastChange = useRef(0)
  const previous = useRef<{ entry: string; id: string; node: HTMLDivElement } | null>(null)
  useLayoutEffect(() => {
    const art = hero.current
    const root = art?.closest<HTMLElement>('.cover-browser')
    const wall = root?.querySelector<HTMLElement>('.cover-wall')
    const old = previous.current
    previous.current = art && id ? { entry, id, node: art } : null
    if (!art || !root || !wall || !old || old.entry === entry || reduce || art.closest('[inert]')) return

    // Lay the outgoing art over the new one while the virtual wall scrolls
    // the selected entry into view. Keep the real controls interactive.
    const bounds = art.getBoundingClientRect()
    if (!bounds.width) return
    const started = performance.now()
    const rapid = started - lastChange.current < 260
    lastChange.current = started
    const offset = root.getBoundingClientRect()
    const ghost = old.node.cloneNode(true) as HTMLDivElement
    ghost.className = 'cover-return'
    ghost.setAttribute('aria-hidden', 'true')
    Object.assign(ghost.style, {
      left: bounds.left - offset.left + 'px',
      top: bounds.top - offset.top + root.scrollTop + 'px',
      width: bounds.width + 'px',
      height: bounds.height + 'px',
      visibility: 'visible'
    })
    root.appendChild(ghost)
    art.style.visibility = 'hidden'
    const animations: Animation[] = []
    let frame = 0,
      attempts = 0
    const run = () => {
      const clip = wall.getBoundingClientRect()
      const tiles = Array.from(wall.querySelectorAll<HTMLElement>('.wall-tile[id]'))
      const target = tiles.find((el) => el.getAttribute('aria-selected') === 'true')
      const source = tiles.find((el) =>
        el.dataset.entry ? el.dataset.entry === old.entry : el.dataset.recording === old.id
      )
      const remaining = wall.dataset.following ? Number(wall.dataset.following) - wall.scrollTop : 0
      const route = (tile: HTMLElement | undefined, returning = false) => {
        if (!tile || rapid) return
        const b = (tile.querySelector('.wall-picture') ?? tile).getBoundingClientRect()
        const cy = b.top + b.height / 2 - (returning ? remaining : 0)
        if (!b.width || cy < clip.top || cy > clip.bottom) return
        const x = b.left + b.width / 2 - bounds.left - bounds.width / 2
        const y = cy - bounds.top - bounds.height / 2
        // Bend the path below the title. A thumbnail near the far right
        // traverses the wall before its cover starts to grow over the hero.
        const ratio = b.width / bounds.width
        return Array.from({ length: 13 }, (_, i) => {
          const t = i / 12
          const dx = x * t * t
          const dy = y * (1 - (1 - t) ** 2)
          return { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + (1 + (ratio - 1) * t) + ')' }
        })
      }
      const incoming = route(target)
      // Wait only for a virtualized destination. Fast skips use a brief
      // crossfade instead of sending multiple full-size covers across the page.
      if (!rapid && !incoming && (attempts++ < 2 || (remaining && performance.now() - started < 265))) {
        frame = requestAnimationFrame(run)
        return
      }
      const outgoing = route(source, true)
      const easing = 'cubic-bezier(.22,.72,.22,1)'
      const back = ghost.animate(
        outgoing || [
          { transform: 'none', opacity: 1 },
          { transform: rapid ? 'scale(.98)' : 'translateY(15px) scale(.86)', opacity: 0 }
        ],
        { duration: rapid ? 130 : outgoing ? 310 : 190, easing, id: 'cover-return' }
      )
      back.onfinish = () => ghost.remove()
      art.style.removeProperty('visibility')
      const fly = art.animate(
        incoming?.reverse() || [
          { transform: rapid ? 'translateY(4px) scale(.98)' : 'translateY(14px) scale(.9)', opacity: 0 },
          { transform: 'none', opacity: 1 }
        ],
        { duration: rapid ? 160 : incoming ? 395 : 230, easing, id: 'cover-arrive' }
      )
      animations.push(back, fly)
      if (target && (incoming || rapid))
        animations.push(
          target.animate([{ scale: 1 }, { scale: 0.91, offset: 0.32 }, { scale: 1 }], {
            duration: rapid ? 160 : 370,
            easing,
            id: 'cover-pick'
          })
        )
    }
    frame = requestAnimationFrame(run)
    return () => {
      cancelAnimationFrame(frame)
      for (const anim of animations) anim.cancel()
      ghost.remove()
      art.style.removeProperty('visibility')
    }
  }, [entry, id, reduce])
  return hero
}
