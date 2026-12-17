import { useLayoutEffect, useRef, type RefObject } from 'react'

function reduced(reduce: boolean) {
  return reduce || matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Rows have fixed heights. Follow the live scroll position, including any
// unfinished travel to the previous selection, and yield to manual navigation.
export function useCoverFollow(
  viewport: RefObject<HTMLDivElement | null>,
  width: number,
  columns: number,
  stride: number,
  gap: number,
  now: number,
  query: string,
  reduce: boolean,
  locate: number
) {
  const previous = useRef<{
    width: number
    columns: number
    stride: number
    query: string
    now: number
    locate: number
  } | null>(null)
  const frame = useRef(0)
  function interrupt() {
    cancelAnimationFrame(frame.current)
    if (viewport.current) delete viewport.current.dataset.following
  }
  useLayoutEffect(() => {
    const el = viewport.current
    if (!el || !width) return
    const old = previous.current
    previous.current = { width, columns, stride, query, now, locate }
    // Keep the user's visible row across resizes, even far from the playing track.
    if (old && old.query === query && old.now === now && old.locate === locate) {
      if (old.stride !== stride || old.columns !== columns) {
        const row = el.scrollTop / old.stride
        const next = Math.floor((Math.floor(row) * old.columns) / columns) + (row % 1)
        el.scrollTop = next * stride
      }
      return
    }
    const center = gap + Math.floor(now / columns) * stride + (stride - gap) / 2
    const end = Math.max(0, Math.min(center - el.clientHeight / 2, el.scrollHeight - el.clientHeight))
    if (!old || old.width !== width || old.query !== query || reduced(reduce)) {
      el.scrollTop = end
      return
    }
    if (now < 0) return
    const start = el.scrollTop
    const delta = end - start
    if (Math.abs(delta) < 1) return
    const duration = Math.min(410, 230 + Math.abs(delta) * 0.28)
    const time = performance.now()
    el.dataset.following = String(end)
    let last = start
    const move = (stamp: number) => {
      if (Math.abs(el.scrollTop - last) > 1) return interrupt()
      const t = Math.max(0, Math.min(1, (stamp - time) / duration))
      el.scrollTop = start + delta * (1 - (1 - t) ** 3)
      last = el.scrollTop
      if (t < 1) frame.current = requestAnimationFrame(move)
      else delete el.dataset.following
    }
    frame.current = requestAnimationFrame(move)
    return interrupt
  }, [viewport, width, columns, stride, gap, now, query, reduce, locate])
  return interrupt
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
    if (!art || !root || !wall || !old || old.entry === entry || reduced(reduce)) return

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
      top: bounds.top - offset.top + 'px',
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
      const tiles = Array.from(wall.querySelectorAll<HTMLElement>('.wall-tile'))
      const target = tiles.find((el) => el.getAttribute('aria-selected') === 'true')
      const source = tiles.find((el) =>
        el.dataset.entry ? el.dataset.entry === old.entry : el.dataset.recording === old.id
      )
      const remaining = wall.dataset.following ? Number(wall.dataset.following) - wall.scrollTop : 0
      const route = (tile: HTMLElement | undefined, returning = false) => {
        if (!tile || rapid) return
        const b = tile.getBoundingClientRect()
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
