import { type Track, active, trackByline } from '../../../../shared/model'
import {
  useState,
  useMemo,
  memo,
  type RefObject,
  useRef,
  useLayoutEffect,
  useImperativeHandle,
  type CSSProperties
} from 'react'
import { largeCover, tileCover } from '../../../../shared/picture'
import { Disc3, ListMusic } from 'lucide-react'
import type { Shared } from '../../lib/appContract'
import { wallLayout, wallNearestRow, wallRadioEntries } from './wallLayout'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useCoverFollow } from './useCoverFlight'
import { useMotion } from '../../lib/useMotion'
import { ListViewport } from '../../ui/ListViewport'
import { Icon } from '../../ui/Controls'

export type CoverAction = { x: number; y: number; origin?: HTMLElement; track: Track; entry?: string; play: () => void }
export function AlbumArt({ track, large }: { track: Track; large?: boolean }) {
  const [broken, failed] = useState('')
  const image = large ? largeCover(track.cover) : tileCover(track.cover)
  if (image && image !== broken)
    return <img draggable={false} src={image} decoding="async" alt="" onError={() => failed(image)} />
  // 无封面的文件也保留可辨识卡片。
  const tint = Array.from(track.album || track.title).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 23)
  return (
    <span
      className="cover-monogram"
      style={{
        background: 'linear-gradient(145deg,hsl(' + tint + ' 46% 52%),hsl(' + (tint + 42) + ' 45% 20%))'
      }}
    >
      <Disc3 aria-hidden />
      {Array.from(track.title.trim()).slice(0, 2).join('')}
    </span>
  )
}

export function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().trim()
}

export type WallControls = { hasCurrent: boolean; first: (play: boolean) => void }

export function useWallTracks(s: Shared['s'], collection: string, query: string) {
  const p = s.prefs
  const hideNext = p.wallSuite === 'radio' && p.wallRadioHide && !collection
  const cutoff = hideNext ? s.current : undefined
  const upcoming = hideNext ? s.queueView?.upcoming : undefined
  const all = useMemo(() => {
    const list = s.lists.find((x) => x.id === collection)
    const entries = list ? list.ids.map((id, i) => ({ id, key: String(i) })) : s.queue
    return entries.filter(({ id }) => s.tracks[id] && !s.tracks[id].video && !s.tracks[id].missing)
  }, [s.lists, s.queue, s.tracks, collection])
  // 按播放计划过滤后再搜索，输入关键词不应重建待播集合。
  const visible = useMemo(() => wallRadioEntries(all, cutoff, upcoming), [all, cutoff, upcoming])
  const items = useMemo(() => {
    if (!query) return visible
    const terms = query.split(/\s+/)
    return visible.filter(({ id }) => {
      const track = s.tracks[id]
      const text = normalize([track.title, track.artist, track.album, track.filename].join(' '))
      return terms.every((term) => text.includes(term))
    })
  }, [visible, query, s.tracks])
  return { all, items, limited: hideNext }
}

export const Wall = memo(function Wall({
  locate,
  controls,
  s,
  en,
  send,
  collection,
  query,
  all,
  items,
  limited,
  context
}: Pick<Shared, 's' | 'en' | 'send'> & {
  locate: number
  controls: RefObject<WallControls | null>
  collection: string
  query: string
  context: (m: CoverAction) => void
} & ReturnType<typeof useWallTracks>) {
  const viewport = useRef<HTMLDivElement>(null)
  const [{ width, height, font }, resize] = useState({ width: 0, height: 0, font: 14 })
  const p = s.prefs
  const bravais = p.wallSuite === 'bravais'
  const lattice = p.wallSuite === 'radio' || p.wallSuite === 'poster'
  const captions = p.wallSuite === 'radio' || (p.wallSuite === 'grid' && p.wallCard)
  const current = active(s)?.id
  const now = useMemo(() => items.findIndex(t => collection ? t.id === current : t.key === s.current),
    [items, collection, current, s.current])
  useLayoutEffect(() => {
    const el = viewport.current!
    const frame = el.closest<HTMLElement>('.cover-browser')
    const measure = () => {
      // 虚拟视口高于外层滚动区时，就近滚动无法露出两端，按未遮挡区域设定高度。
      if (frame?.clientHeight) el.style.maxBlockSize = frame.clientHeight + 'px'
      if (el.clientWidth) resize({
        width: el.clientWidth, height: el.clientHeight, font: parseFloat(getComputedStyle(el).fontSize)
      })
    }
    const observer = new ResizeObserver(measure)
    if (frame) observer.observe(frame)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])
  const gap = s.prefs.wallBleed ? 2 : width < 820 ? 10 : 14
  // 行间距包含标题。横坐标和封面飞行动画始终按方形图片计算，启用标题卡片时也一样。
  const sideTitle = captions && height < font * 8 + gap * 2
  const captionHeight = height < font * 8 + gap * 2 ? 0 : Math.ceil(font * 1.55) + 6
  const caption = captions ? captionHeight : 0
  const available = Math.max(62, height - gap - caption)
  const maxCell = 160
  const cell = Math.min(maxCell, Math.max(102, width / 10.9), available)
  const columns = sideTitle ? Math.max(1, Math.floor((width - gap) / (font * 11))) :
    lattice ? Math.max(2, Math.ceil((width - gap) / Math.min(maxCell, available))) :
    Math.max(3, Math.round((width - gap) / cell), Math.ceil((width - gap) / available))
  const stagger = bravais ? 0.5 : 0
  const pitch = Math.max(gap + 1, Math.floor((width - gap) / (columns + stagger)))
  const size = pitch - gap
  const stride = sideTitle ? Math.min(available, Math.ceil(font * 5.5)) : pitch + caption
  const windows = bravais && p.wallLook === 'partial' ? p.wallWindows : 0
  const layout = useMemo(() => wallLayout(windows, columns), [windows, columns])
  const period = layout.row(items.length - 1) + 1
  // 按完整轮次回收，队列、菜单和键盘始终用原始位置索引，区分同曲重复项。
  const loop = bravais && !p.wallFinite && !query && !collection && period > 0
  const offset = loop ? period * (2 + Math.ceil((height / stride + 3) / period)) : 0
  const rows = period + 2 * offset
  const contentHeight = rows * stride + gap * 2
  const grid = useVirtualizer({
    count: width ? rows : 0,
    getScrollElement: () => viewport.current,
    estimateSize: () => stride,
    overscan: 3
  })
  useLayoutEffect(() => {
    grid.measure()
  }, [grid, stride])
  useLayoutEffect(() => {
    if (locate) viewport.current?.scrollIntoView({ block: 'nearest' })
  }, [locate])
  const { cursor, focus, interrupt, remember } = useCoverFollow(viewport, {
    width, height, columns, stride, gap, layout, offset, period, now, current: s.current, items,
    query, limited, collection, reduce: useMotion(p).collections, locate, follow: p.wallFollow
  })
  const primaryRow = (row: number) => wallNearestRow(row,
    ((grid.scrollOffset ?? 0) + height / 2) / stride - .5, loop ? period : 0)
  const visibleRows = grid.getVirtualItems()
  const cursorRow = primaryRow(layout.row(cursor))
  // 滚轮可能回收键盘目标，从首个完整可见行继续，避免激活数百行外的歌曲。
  const firstRow = Math.ceil((grid.scrollOffset ?? 0) / stride) % Math.max(1, period)
  const mounted = visibleRows.some(row => row.index === cursorRow)
  const navigation = mounted ? cursor : Math.min(items.length - 1, layout.before(firstRow * columns))
  // 按首尾键后目标行挂载前可能又收到按键，不能误判为滚轮操作。
  const pendingKey = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (mounted || pendingKey.current !== cursor) pendingKey.current = undefined
  }, [mounted, cursor])
  function manualScroll() {
    pendingKey.current = undefined
    interrupt()
  }
  useLayoutEffect(() => {
    const el = viewport.current
    if (!offset || !el) return
    const home = offset * stride
    const span = period * stride
    const center = () => {
      if (el.scrollTop < home - span || el.scrollTop >= home + 2 * span)
        el.scrollTop = home + ((el.scrollTop - home) % span + span) % span
    }
    center()
    el.addEventListener('scroll', center)
    return () => el.removeEventListener('scroll', center)
  }, [offset,period,stride])
  function choose(i: number) {
    if (!items[i]) return
    if (i === now) {
      send({ type: 'toggle' })
      return
    }
    if (collection) {
      const scope=s.prefs.filteredQueue?items:all
      send({ type: 'play', ids: scope.map(t=>t.id), index: scope.indexOf(items[i]) })
    }
    else send({ type: 'select', id: items[i].key })
  }
  // 首个搜索结果可能位于虚拟渲染范围外。
  useImperativeHandle(controls, () => ({
    hasCurrent: now >= 0,
    first(play) {
      if (!items.length) return
      interrupt()
      viewport.current?.focus({ preventScroll: true })
      viewport.current?.scrollIntoView({ block: 'nearest' })
      focus(0)
      grid.scrollToIndex(offset, { align: 'start' })
      remember()
      if (play) choose(0)
    }
  }))
  function menuAt(i: number, x: number, y: number) {
    const item = items[i]
    if (!item) return
    viewport.current?.focus({ preventScroll: true })
    focus(i)
    context({
      x,
      y,
      origin: viewport.current ?? undefined,
      track: s.tracks[item.id],
      entry: collection ? undefined : item.key,
      play: () => choose(i)
    })
  }
  return (
    <ListViewport
      en={en}
      enabled={width > 0 && !loop}
      sideDock={height < 2 * maxCell}
      contentHeight={contentHeight}
      onReturn={manualScroll}
      ref={viewport}
      className="cover-wall scroll"
      data-loop={loop}
      onWheel={manualScroll}
      onPointerDown={manualScroll}
      role="listbox"
      tabIndex={0}
      aria-label={en ? 'Choose by cover' : '按封面选歌'}
      aria-activedescendant={items[navigation] ? 'cover-choice-' + navigation : undefined}
      onKeyDown={(e) => {
        if (e.altKey || e.metaKey || e.ctrlKey || !items.length) return
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault()
          e.stopPropagation()
          const rect = viewport.current?.querySelector('[data-cursor="true"]')?.getBoundingClientRect()
          if (rect) menuAt(navigation, rect.x + rect.width / 2, rect.y + rect.height / 2)
          return
        }
        const from = pendingKey.current ?? navigation
        const keys: Record<string, number> = {
          ArrowLeft: from - 1,
          ArrowRight: from + 1,
          ArrowUp: layout.vertical(from, -1),
          ArrowDown: layout.vertical(from, 1),
          Home: 0,
          End: items.length - 1
        }
        if (e.key === 'Enter' || e.key === ' ') {
          if (!e.repeat) choose(from)
        } else if (Object.hasOwn(keys, e.key)) {
          interrupt()
          const i = loop ? (keys[e.key] + items.length) % items.length : Math.max(0, Math.min(items.length - 1, keys[e.key]))
          pendingKey.current = i
          focus(i)
          e.currentTarget.scrollIntoView({ block: 'nearest' })
          grid.scrollToIndex(primaryRow(layout.row(i)), { align: 'auto' })
          remember()
        } else return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {!items.length && (
        <div className="wall-empty">
          <ListMusic />
          {query
            ? en
              ? 'No matching songs in this collection'
              : '当前范围内没有匹配的歌曲'
            : en
              ? 'No songs here. Choose another playlist.'
              : '这里还没有歌曲，试试其他歌单'}
        </div>
      )}
      <div
        className="wall-surface"
        data-side-title={sideTitle}
        style={{
          height: contentHeight,
          '--tile-width': size + 'px',
          '--tile-height': stride - gap - caption + 'px',
          '--grid-caption': (p.wallCard ? captionHeight : 0) + 'px',
          '--wall-anchor': (grid.scrollOffset ?? 0) / Math.max(1, contentHeight - height) * rows,
          '--caption-size': caption + 'px'
        } as CSSProperties}
      >
        {visibleRows.map((row) => {
          const logical = row.index % period
          const mirror = row.index !== primaryRow(logical)
          const start = layout.before(logical * columns)
          const group = items.slice(start, layout.before((logical + 1) * columns))
          const left =
            period === 1 && !windows
              ? (width - group.length * pitch + gap) / 2
              : (width - (columns + stagger) * pitch + gap) / 2 + (logical % 2) * pitch * stagger
          return (
            <div
              key={row.key}
              className="wall-row"
              aria-hidden={mirror || undefined}
              role="presentation"
              style={{ '--wall-row': row.index, top: row.index * stride + gap, left, gap } as CSSProperties}
            >
              {group.map((t, j) => {
                const i = start + j
                const cell = layout.slot(i) % columns
                const track = s.tracks[t.id]
                const center=(grid.scrollRect?.height??0)/2
                const distance=Math.min(1,Math.hypot((cell+.5-columns/2)/columns*2,
                  ((row.index+.5)*stride-(grid.scrollOffset??0)-center)/Math.max(1,center)))
                const edge=i===now||i===navigation?0:distance*distance
                const title = [track.title, trackByline(track)].filter(Boolean).join(' · ')
                return (
                  <button
                    type="button"
                    className="wall-tile"
                    style={{
                      left: windows ? (cell-j)*pitch : undefined,
                      translate: bravais && p.wallStack && (cell === 0 || cell === columns - 1)
                        ? (cell ? '-15%' : '15%')+' 0' : undefined,
                      rotate: bravais && p.wallTilt && collection ? (i%2 ? '-3deg' : '3deg') : undefined,
                      borderRadius:s.prefs.wallSquare?0:undefined,
                      scale:s.prefs.wallMinSize<100 ? 1-(1-s.prefs.wallMinSize/100)*edge:undefined,
                      opacity:s.prefs.wallMinOpacity<100 ? 1-(1-s.prefs.wallMinOpacity/100)*edge:undefined
                    }}
                    role="option"
                    key={t.key + '/' + t.id}
                    tabIndex={-1}
                    aria-selected={i === now}
                    aria-label={title}
                    data-tip={title}
                    aria-posinset={i + 1}
                    aria-setsize={items.length}
                    data-cursor={!mirror && i === navigation}
                    data-entry={collection ? undefined : t.key}
                    data-recording={track.id}
                    aria-haspopup="menu"
                    onContextMenu={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      menuAt(i, e.clientX, e.clientY)
                    }}
                    id={mirror ? undefined : 'cover-choice-' + i}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      viewport.current?.focus({ preventScroll: true })
                      focus(i)
                      choose(i)
                    }}
                  >
                    <span className="wall-picture">
                      <AlbumArt track={track} />
                      {lattice && <span aria-hidden className="wall-poster">
                        {!p.wallBadge && i !== now && <b>{i + 1}</b>}
                        {p.wallSuite === 'poster' && <span>{track.title}</span>}
                      </span>}
                      {i === now ? (
                        <span className="wall-current" aria-hidden data-playing={s.playing}>
                          <i />
                          <i />
                          <i />
                        </span>
                      ) : (
                        <span className="wall-play" aria-hidden>
                          <Icon name="playSolid" size={20} />
                        </span>
                      )}
                    </span>
                    {(p.wallSuite === 'grid' || p.wallSuite === 'radio') &&
                      <span aria-hidden className="wall-caption">{track.title}</span>}
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
    </ListViewport>
  )
})
