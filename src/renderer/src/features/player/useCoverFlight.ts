import { useWallMorph } from './useWallMorph'
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { wallCursorAfterEdit, wallIndexOf, wallNearestRow, wallScrollAfterResize, type WallEntry, type WallPosition, type wallLayout } from './wallLayout'
import { forgetWallPositions, readPosition, savePosition, useWallSnapshot, wallPositionKey } from './wallMemory'

type WallView = {
  columns: number; stride: number; width: number; height: number; offset: number; period: number
  layout: ReturnType<typeof wallLayout>
}
type WallOrigin = { view: WallView & { end: number }; top: number }
type FollowOptions = WallView & {
  gap: number; now: number; current: string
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

// 用户滚动前保留原始行，避免每次列数变化都对首项取整而逐渐丢失歌曲。
export function useCoverFollow(viewport: RefObject<HTMLDivElement | null>, {
  width, height, columns, stride, gap, layout, offset, period, now, current, items,
  query, limited, collection, reduce, locate, follow
}: FollowOptions) {
  useWallMorph(viewport,collection,reduce)
  const [cursor, focus] = useState(Math.max(now, 0))
  const previous = useRef<{
    view: WallView & {end: number}; current: string; now: number; items: FollowOptions['items']
    query: string; limited: boolean; locate: number
  } | null>(null)
  const origin = useRef<WallOrigin | null>(null)
  const resume = useRef(new Map<string, WallPosition & { origin: WallOrigin & { current: string; now: number } }>())
  const last = useRef(0)
  const frame = useRef(0)
  const selection = useRef(cursor)
  useLayoutEffect(() => { selection.current = cursor }, [cursor])
  useWallSnapshot(() => {
    const state = previous.current
    if (!state) return
    const key = wallPositionKey(collection, state.limited, !!state.query)
    // 清理取消跟随动画前读取目标，手动滚动会清除目标，优先保留用户位置。
    const target = viewport.current?.dataset.following
    const displayed = bookmark(state.items, target ? now : selection.current, state.view,
      target ? Number(target) : last.current)
    savePosition(key, displayed, state.current)
  })
  function interrupt() {
    cancelAnimationFrame(frame.current)
    if (viewport.current) delete viewport.current.dataset.following
  }
  // 键盘定位后可能立即切换歌单，不能等下一帧的滚动事件才保存位置。
  const remember = useCallback(() => {
    const el = viewport.current
    const view = previous.current?.view
    // 切换布局时浏览器会先按过渡中的尺寸截短滚动距离，不能覆盖用户的原始锚点。
    if (!el || !view || el.clientWidth !== view.width || el.clientHeight !== view.height) return
    if (Math.abs(el.scrollTop - last.current) > .5) {
      last.current = el.scrollTop
      origin.current = { view, top: el.scrollTop }
    }
  }, [viewport])
  useLayoutEffect(() => {
    const el = viewport.current!
    el.addEventListener('scroll', remember)
    return () => {
      el.removeEventListener('scroll', remember)
      interrupt()
    }
  }, [viewport, remember])

  useLayoutEffect(() => {
    const el = viewport.current
    // 侧边停靠会收窄视口，等列数对应实际宽度后再恢复首行，避免按中间布局换算两次。
    if (!el || !width || el.clientWidth !== width) return
    const old = previous.current
    const view = { columns, stride, width, height, offset, period, layout, end: Math.max(0, el.scrollHeight - el.clientHeight) }
    previous.current = { view, current, now, items, query, limited, locate }
    const changed = old && old.current !== current
    const locating = old && old.locate !== locate
    const queryChanged = old && old.query !== query
    const scope = old && (queryChanged || old.limited !== limited)
    const resizing = old && (old.view.layout !== layout || old.view.height !== height ||
      old.view.stride !== stride || old.view.offset !== offset)
    const moving = old && old.items !== items && !queryChanged &&
      (old.items.length !== items.length || old.items.some((item, i) =>
        item.key !== items[i].key || item.id !== items[i].id))
    const traveling = el.dataset.following !== undefined
    if (old && !resizing && !scope && !changed && !locating && !moving && !(traveling && (reduce || !follow))) return
    interrupt()
    // 切换范围可能先把占位高度缩到零。记录原偏移以及当前项在这个范围里的序号。
    const reset = locating || (changed && follow)
    if (scope && !reset && (!old.query || !queryChanged)) {
      const base = origin.current ?? { view: old.view, top: last.current }
      const saved = bookmark(old.items, selection.current, base.view, base.top)
      const key = wallPositionKey(collection, old.limited, !!old.query)
      // 切歌单会卸载整面封面墙，此时另一种范围的锚点也要能恢复。
      savePosition(key, saved, old.current)
      if (saved) resume.current.set(key, { ...saved, origin: { ...base, current: old.current, now: old.now } })
      else resume.current.delete(key)
    }
    if (queryChanged) {
      for (const key of resume.current.keys()) if (key.endsWith('.result')) resume.current.delete(key)
    }
    if (reset) {
      resume.current.clear()
      forgetWallPositions(collection)
    } else if (changed && !collection) {
      resume.current.delete(wallPositionKey('', true))
      resume.current.delete(wallPositionKey('', true, true))
      forgetWallPositions('', true)
    }
    const key = wallPositionKey(collection, limited, !!query)
    // 关闭跟随时完整队列仍可沿用手动位置，隐藏范围则必须属于同一次播放项。
    const playing = !collection && (follow || limited) ? current : undefined
    const restore = (!old || scope) && !reset && !(queryChanged && query)
    const local = restore && resume.current.get(key)
    const saved = local || (restore && readPosition(key, playing))
    // 选择器关闭时队列也可能变更。原位置被移除后不能凭歌曲编号匹配其他重复项。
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
      if (local && first >= 0) {
        const base = local.origin
        const row = Math.floor(base.top / base.view.stride) % base.view.period
        const same = base.view.layout.before(row * base.view.columns) === first &&
          base.view.period === base.view.layout.row(items.length - 1) + 1
        // 隐藏期间也可以在索引拖动当前项。即使首行和总行数不变，旧位置也可能不再包含它。
        if (same || !collection) {
          const edit = !collection && (!same || base.now !== now) ? { first, previousPlaying: base.now } : undefined
          if (!edit) origin.current = base
          const playing = follow && base.current === current ? now : undefined
          place(wallScrollAfterResize(base.view, view, base.top, playing, edit), !edit)
          return
        }
      }
      place(saved.bottom && !offset ? view.end :
        (offset + (first < 0 ? layout.row(restored) : layout.row(first) + saved.fraction)) * stride)
      return
    }
    if (old && !queryChanged && !seek && !(traveling && follow)) {
      if (!moving && !resizing) return
      if (moving) {
        const row = Math.floor(last.current / old.view.stride) % Math.max(1, old.view.period)
        const top = old.view.layout.before(row * old.view.columns)
        const first = wallCursorAfterEdit(old.items, items, top, collection)
        place(wallScrollAfterResize(old.view, view, last.current, follow && !changed && !collection ? now : undefined,
          first < 0 ? undefined : { first, previousPlaying: old.now }))
        return
      }
      const base = origin.current ?? { view: old.view, top: last.current }
      place(wallScrollAfterResize(base.view, view, base.top, follow ? now : undefined), true)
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

  return { cursor, focus, interrupt, remember }
}

// 队列可能多次包含同一录音，切歌时跟踪具体队列项，仅在曲库列表中使用录音编号。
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

    // 虚拟封面墙滚动到选中项时旧封面覆盖新封面，实际控件仍可交互。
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
        // 路径从标题下方弯过，最右侧缩略图先横越封面墙，再向主封面放大。
        const ratio = b.width / bounds.width
        return Array.from({ length: 13 }, (_, i) => {
          const t = i / 12
          const dx = x * t * t
          const dy = y * (1 - (1 - t) ** 2)
          return { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + (1 + (ratio - 1) * t) + ')' }
        })
      }
      const incoming = route(target)
      // 只等待虚拟化目标。快速切歌用短交叉淡化，避免多张全尺寸封面飞过页面。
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
