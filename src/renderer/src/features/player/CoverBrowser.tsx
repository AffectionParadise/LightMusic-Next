import { FieldClear, useSearchHint } from '../../ui/Inputs'
import { imageAction } from '../../ui/ResourceTools'
import { largeCover, tileCover } from '../../../../shared/picture'
import { rubyText } from '../lyrics/RubyText'
import {
  memo,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject
} from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ChevronDown, Disc3, ListMusic, Search } from 'lucide-react'
import { Icon } from '../../ui/Controls'
import { active, trackByline, type Track } from '../../../../shared/model'
import { currentLine } from '../../../../core/lyrics'
import type { Shared } from '../../App'
import { Choice, PopupMenu, Submenu } from '../../ui/Popups'
import { TrackShortcuts } from '../tracks/TrackShortcuts'
import { useMotion } from '../../lib/useMotion'
import { useCoverFlight, useCoverFollow } from './useCoverFlight'
import './coverBrowser.css'
import './wallLayout.css'
import { Reveal } from '../../ui/Disclosure'
import { WallChoice, WallIndex } from './WallIndex'
import { wallLayout, wallNearestRow, type WallPosition, type WallSearch } from './wallLayout'

type CoverAction = { x: number; y: number; origin?: HTMLElement; track: Track; entry?: string; play: () => void }
function CoverMenu({
  menu,
  s,
  en,
  send,
  open,
  close
}: Pick<Shared, 's' | 'en' | 'send' | 'open'> & { menu: CoverAction; close: () => void }) {
  const { track, entry } = menu
  const id = track.id
  const current = entry ? entry === s.current : active(s)?.id === id
  const playing = current && s.playing
  const liked = s.lists.find((l) => l.id === 'liked')?.ids.includes(id)
  const lists = s.lists.filter((l) => l.id !== 'local' && l.id !== 'liked')
  const cn = (zh: string, english: string) => (en ? english : zh)
  return (
    <PopupMenu anchor={menu} label={cn('歌曲操作', 'Track actions')} close={close} cls="track-menu">
      <Choice icon={playing ? 'pause' : 'play'} click={menu.play}>
        {playing ? cn('暂停', 'Pause') : cn('播放', 'Play')}
      </Choice>
      <Choice icon="playNext" click={() => send({ type: 'insert', ids: [id] })}>
        {cn('下一首播放', 'Play next')}
      </Choice>
      <Choice icon="append" click={() => send({ type: 'append', ids: [id] })}>
        {cn('追加到队尾', 'Append')}
      </Choice>
      <Choice icon={liked ? 'favorited' : 'favorite'} click={() => send({ type: 'like', ids: [id] })}>
        {liked ? cn('取消收藏', 'Unfavorite') : cn('收藏歌曲', 'Favorite')}
      </Choice>
      {!!lists.length && (
        <Submenu icon="addToPlaylist" label={cn('添加到歌单', 'Add to playlist')}>
          {lists.map((l) => (
            <Choice
              key={l.id}
              icon="playlistAdd"
              click={() => send({ type: 'addTo', ids: [id], list: l.id })}
            >
              {l.title}
            </Choice>
          ))}
        </Submenu>
      )}
      <hr />
      {track.source && <TrackShortcuts track={track} jobs={s.jobs} en={en} send={send} open={open} />}
      <button role="menuitem" onClick={() => open('mv:' + id)}>
        <Icon name="videoSearch" />
        <span>{cn('查找 MV', 'Find music videos')}</span>
      </button>
      {current && (
        <Choice icon="songInfo" click={() => open('info')}>
          {cn('歌曲信息', 'Track details')}
        </Choice>
      )}
      {current && track.source && (
        <Choice icon="sourceSwitch" click={() => open('sourceChoice')}>
          {cn('手动换源', 'Switch source')}
        </Choice>
      )}
      {track.source ? (
        <Choice icon="external" click={() => send({ type: 'sourcePage', id })}>
          {cn('打开来源网页', 'Open source page')}
        </Choice>
      ) : (
        <Choice icon="locateFile" click={() => send({ type: 'reveal', id })}>
          {cn('打开所在位置', 'Show in folder')}
        </Choice>
      )}
      {entry && (
        <>
          <hr />
          <Choice icon="queueRemove" click={() => send({ type: 'unqueue', ids: [entry] })}>
            {cn('移出队列', 'Remove from queue')}
          </Choice>
        </>
      )}
    </PopupMenu>
  )
}

type Props = Pick<Shared, 's' | 'en' | 'send' | 'open'> & {
  positions?: Map<string, WallPosition>
  time: number
  credits: ReactNode
  actions: ReactNode
}
function AlbumArt({ track, large }: { track: Track; large?: boolean }) {
  const [broken, failed] = useState('')
  const image = large ? largeCover(track.cover) : tileCover(track.cover)
  if (image && image !== broken)
    return <img draggable={false} src={image} decoding="async" alt="" onError={() => failed(image)} />
  // A recognizable tile even for files without artwork.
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

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().trim()
}

type WallControls = { hasCurrent: boolean; first: (play: boolean) => void }

function useWallTracks(s: Shared['s'], collection: string, query: string) {
  const p = s.prefs
  const hideNext = p.wallSuite === 'radio' && p.wallRadioHide && !collection
  const cutoff = hideNext ? s.current : undefined
  const all = useMemo(() => {
    const list = s.lists.find((x) => x.id === collection)
    const entries = list ? list.ids.map((id, i) => ({ id, key: String(i) })) :
      hideNext ? s.queue.slice(0, s.queue.findIndex(item => item.key === cutoff) + 1) : s.queue
    return entries.filter(({ id }) => s.tracks[id] && !s.tracks[id].video && !s.tracks[id].missing)
  }, [s.lists, s.queue, s.tracks, collection, hideNext, cutoff])
  const items = useMemo(() => {
    if (!query) return all
    const terms = query.split(/\s+/)
    return all.filter(({ id }) => {
      const track = s.tracks[id]
      const text = normalize([track.title, track.artist, track.album, track.filename].join(' '))
      return terms.every((term) => text.includes(term))
    })
  }, [all, query, s.tracks])
  return { all, items, limited: hideNext }
}

const Wall = memo(function Wall({
  locate,
  positions,
  searches,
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
  positions?: Map<string, WallPosition>
  searches?: Map<string, WallSearch>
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
      // scrollIntoView(nearest) cannot expose both ends of a virtual viewport
      // taller than its outer scroller. Size it to the unobscured area.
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
  // Row pitch includes the caption. Horizontal positions and cover flights
  // always use the square artwork, including while title cards are enabled.
  const sideTitle = captions && height < font * 8 + gap * 2
  const captionHeight = height < font * 8 + gap * 2 ? 0 : Math.ceil(font * 1.55) + 6
  const caption = captions ? captionHeight : 0
  const available = Math.max(62, height - gap - caption)
  const cell = Math.min(160, Math.max(102, width / 10.9), available)
  const columns = sideTitle ? Math.max(1, Math.floor((width - gap) / (font * 11))) :
    lattice ? Math.max(2, Math.ceil((width - gap) / Math.min(160, available))) :
    Math.max(3, Math.round((width - gap) / cell), Math.ceil((width - gap) / available))
  const stagger = bravais ? 0.5 : 0
  const pitch = Math.max(gap + 1, Math.floor((width - gap) / (columns + stagger)))
  const size = pitch - gap
  const stride = sideTitle ? Math.min(available, Math.ceil(font * 5.5)) : pitch + caption
  const windows = bravais && p.wallLook === 'partial' ? p.wallWindows : 0
  const layout = useMemo(() => wallLayout(windows, columns), [windows, columns])
  const period = layout.row(items.length - 1) + 1
  // Recycle complete passes. The queue, menu and keyboard always use the
  // original occurrence index, including when the same song occurs twice.
  const loop = bravais && !p.wallFinite && !query && !collection && period > 0
  const offset = loop ? period * (2 + Math.ceil((height / stride + 3) / period)) : 0
  const rows = period + 2 * offset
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
  const { cursor, focus, interrupt } = useCoverFollow(viewport, {
    width, height, columns, stride, gap, layout, offset, period, now, current: s.current, items,
    query, limited, collection, positions, searches, reduce: useMotion(p).collections, locate, follow: p.wallFollow
  })
  const primaryRow = (row: number) => wallNearestRow(row,
    ((grid.scrollOffset ?? 0) + height / 2) / stride - .5, loop ? period : 0)
  const visibleRows = grid.getVirtualItems()
  const cursorRow = primaryRow(layout.row(cursor))
  // Wheel scrolling may recycle the keyboard target. Resume from the first
  // complete visible row instead of activating a song hundreds of rows away.
  const firstRow = Math.ceil((grid.scrollOffset ?? 0) / stride) % Math.max(1, period)
  const mounted = visibleRows.some(row => row.index === cursorRow)
  const navigation = mounted ? cursor : Math.min(items.length - 1, layout.before(firstRow * columns))
  // A second key can arrive after End/Home changes the cursor but before
  // the virtualizer mounts the requested row. Do not treat that as a wheel.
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
  // The first search result may be outside the virtualized rows.
  useImperativeHandle(controls, () => ({
    hasCurrent: now >= 0,
    first(play) {
      if (!items.length) return
      interrupt()
      viewport.current?.focus({ preventScroll: true })
      viewport.current?.scrollIntoView({ block: 'nearest' })
      focus(0)
      grid.scrollToIndex(offset, { align: 'start' })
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
    <div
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
          height: rows * stride + gap * 2,
          '--tile-width': size + 'px',
          '--tile-height': stride - gap - caption + 'px',
          '--grid-caption': (p.wallCard ? captionHeight : 0) + 'px',
          '--wall-anchor': (grid.scrollOffset ?? 0) / Math.max(1, rows * stride + gap * 2 - height) * rows,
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
    </div>
  )
})

export function CoverBrowser({ s, en, send, open, time, actions, credits, positions }: Props) {
  const t = active(s)
  const [menu, context] = useState<CoverAction>()
  const hero = useCoverFlight(s.current, t?.id, useMotion(s.prefs).collections)
  // The playback clock rerenders the lyric preview, not the cover grid.
  const dispatch = useRef(send)
  useLayoutEffect(() => {
    dispatch.current = send
  }, [send])
  const chooseTrack = useCallback<Shared['send']>((c) => dispatch.current(c), [])
  const [id, choose] = useState(t ? '' : 'local')
  const [query, search] = useState('')
  // Search text lives only while the picker is open and memory is enabled.
  // Each scope keeps its result cursor separate from its unfiltered position.
  const searches = useMemo(() => positions && new Map<string, WallSearch>(), [positions])
  function browse(next: string) {
    if (next === id) return
    searches?.delete(id)
    if (searches && query) {
      searches.set(id, { text: query })
      if (searches.size > 32) searches.delete(searches.keys().next().value!)
    }
    search(searches?.get(next)?.text ?? '')
    choose(next)
  }
  const [locate, follow] = useState(0)
  const swipe=useRef<{x:number;y:number;pointer:number}|undefined>(undefined)
  const consumedSwipe=useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const hint = useSearchHint(input, en ? 'Song, artist or album' : '搜索歌曲、歌手、专辑',
    en ? 'Search songs' : '搜索歌曲', en ? 'Search' : '搜索')
  const controls = useRef<WallControls>(null)
  const [fold, setFold] = useState(0)
  const [indexOpen, setIndexOpen] = useState(false)
  const cancelReorder = useRef<(() => boolean) | null>(null)
  const indexButton = useRef<HTMLButtonElement>(null)
  const p = s.prefs
  const folded = p.wallSuite === 'bravais' ? fold : 0
  const focusSearch = useCallback(() => {
    input.current?.focus({ preventScroll: true })
    input.current?.select()
    input.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  // In a short viewport the open drawer covers and disables the toolbar.
  // Restore focus only once the closing overlay no longer intercepts it.
  const pendingFocus = useRef<'index' | 'search' | null>(null)
  const closeIndex = useCallback(() => {
    pendingFocus.current = 'index'
    setIndexOpen(false)
  }, [])
  const revealSearch = useCallback(() => {
    if (!indexOpen) return focusSearch()
    pendingFocus.current = 'search'
    setIndexOpen(false)
  }, [indexOpen, focusSearch])
  useLayoutEffect(() => {
    if (indexOpen) {
      // Reveal keeps its subtree mounted when an exit is reversed.
      const field = indexButton.current?.closest('.cover-browser')?.querySelector<HTMLInputElement>('.wall-index input')
      field?.focus({ preventScroll: true })
      field?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (pendingFocus.current === 'search') focusSearch()
    else if (pendingFocus.current === 'index') indexButton.current?.focus()
    pendingFocus.current = null
  }, [indexOpen, focusSearch])
  useLayoutEffect(() => {
    function find(e: KeyboardEvent) {
      if (
        e.isComposing ||
        e.defaultPrevented ||
        document.querySelector('.popup-layer:not([inert]) > .backdrop,.popup-menu,[role="dialog"]')
      )
        return
      if (e.key === 'Escape' && indexOpen) {
        e.preventDefault()
        e.stopPropagation()
        if (!cancelReorder.current?.()) closeIndex()
        return
      }
      if(s.prefs.wallShortcut && !e.ctrlKey&&!e.shiftKey&&!e.altKey&&!e.metaKey && e.key.toUpperCase()===s.prefs.wallShortcutKey &&
        !(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable=true],[role=textbox]')){
        e.preventDefault()
        e.stopPropagation()
        if (e.repeat) return
        if (s.prefs.wallAction === 'search') {
          revealSearch()
        } else open('commands')
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        revealSearch()
      } else if (e.key === 'Escape' && query) {
        e.preventDefault()
        search('')
      }
    }
    window.addEventListener('keydown', find, true)
    return () => window.removeEventListener('keydown', find, true)
  }, [query,s.prefs.wallShortcut,s.prefs.wallShortcutKey,s.prefs.wallAction,open,indexOpen,revealSearch,closeIndex])
  const list = s.lists.find((l) => l.id === id)
  const term = normalize(query)
  const tracks = useWallTracks(s, list?.id || '', term)
  // Cover commands capture an occurrence index. A reorder must invalidate it, including duplicate tracks.
  useLayoutEffect(() => {
    context(undefined)
  }, [s.current, list?.id, query])
  const order = list?.ids ?? s.queue
  const before = useRef(order)
  useLayoutEffect(() => {
    const previous = before.current
    before.current = order
    if (menu && previous !== order && (previous.length !== order.length ||
        previous.some((entry, i) => typeof entry === 'string'
          ? entry !== order[i]
          : entry.key !== s.queue[i]?.key || entry.id !== s.queue[i]?.id))) context(undefined)
  }, [order, menu, s.queue])
  const at = Math.max(0, currentLine(s.lines, time + s.prefs.offset))
  const line = s.lines[at]
  const second =
    [line?.roman, s.prefs.translation && line?.sub].filter(Boolean).join(' · ') || s.lines[at + 1]?.text
  const titles: Record<string, string> = {
    local: en ? 'Local music' : '本地音乐',
    liked: en ? 'Favorites' : '我的收藏'
  }
  const queue = en ? 'Play queue' : '播放队列'
  const label = list ? titles[list.id] || list.title : queue
  const indexLabel = en ? 'Index' : '索引'
  const cardLabel = en ? 'Show title cards' : '显示歌名卡片'
  const findKeys = ['Control+F', 'Meta+F', p.wallShortcut && p.wallAction === 'search' && p.wallShortcutKey]
    .filter(Boolean).join(' ')
  return (
    <section className="cover-browser" data-suite={p.wallSuite} data-fold={folded}
      data-direction={p.wallDirection} data-wide={p.wallWide} data-look={p.wallLook}
      data-vignette={p.wallVignette} data-card={p.wallSuite === 'grid' && p.wallCard}
      style={{touchAction:p.wallGesture==='off'?undefined:'pan-y pinch-zoom',
        '--wall-tint': p.wallTint === 'none' ? 'transparent' :
          'color-mix(in srgb, '+(p.wallTint==='custom' ? p.wallColor : 'var(--'+p.wallTint+')')+' '+p.wallTintAmount+'%, transparent)'} as CSSProperties}
      aria-label={en ? 'Cover browser' : '封面选歌'}
      onPointerDown={e=>{
        swipe.current=undefined
        consumedSwipe.current=false
        const button=(e.target as HTMLElement).closest('button,input,select,a,label')
        const touchTile = e.pointerType!=='mouse' && button?.matches('.wall-tile')
        if(!e.isPrimary||s.prefs.wallGesture==='off'||e.button!==0||(button&&!touchTile))return
        swipe.current={x:e.clientX,y:e.clientY,pointer:e.pointerId}
      }}
      onClickCapture={e=>{
        if (consumedSwipe.current && e.detail && (e.target as Element).closest('.wall-tile')) {
          e.preventDefault()
          e.stopPropagation()
          consumedSwipe.current=false
        }
      }}
      onPointerCancel={()=>{swipe.current=undefined}}
      onPointerUp={e=>{
        const start=swipe.current
        swipe.current=undefined
        if(start?.pointer!==e.pointerId || start.x-e.clientX<70 || Math.abs(start.y-e.clientY)>32)return
        consumedSwipe.current=true
        e.preventDefault()
        if(s.prefs.wallGesture==='search')revealSearch()
        if(s.prefs.wallGesture==='commands')open('commands')
      }}>
      {t?.cover && (
        <div
          className="wall-haze"
          key={t.cover}
          style={{ backgroundImage: 'url(' + JSON.stringify(t.cover) + ')' }}
        />
      )}
      <div className="wall-tools">
        <div className="wall-scope">
          <label className="wall-collection">
            <ListMusic size={16} />
            <span>{label}</span>
            <small>{tracks.items.length}</small>
            <ChevronDown size={14} />
            <select
              value={list?.id || ''}
              aria-label={en ? 'Browse collection' : '选择选歌范围'}
              data-tip={label}
              onChange={(e) => browse(e.target.value)}
            >
              <option value="">{queue}</option>
              {s.lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {titles[l.id] || l.title}
                </option>
              ))}
            </select>
          </label>
          <Reveal mode="inline">{p.wallSuite === 'bravais' &&
            <button className="btn" aria-expanded={!folded} onClick={() => setFold((fold+1)%3)}
              aria-label={folded === 2 ? (en ? 'Reopen information' : '重新展开信息') : undefined}>
              {(en ? ['Collapse','Fold','Reopen'] : ['收为书脊','折到边缘','展开信息'])[folded]}
            </button>}</Reveal>
          <Reveal mode="inline">{p.wallSuite === 'grid' &&
            <button className="btn wall-captions" aria-label={cardLabel} aria-pressed={p.wallCard}
              data-tip={cardLabel} onClick={() => send({ type: 'settings', patch: { wallCard: !p.wallCard } })}>
              <Icon name="wallCaptions" size={17} />
              <span>{en ? 'Titles' : '歌名'}</span>
            </button>}</Reveal>
        </div>
        <WallChoice illustrated en={en} value={p.wallSuite} change={wallSuite => {
          setFold(0)
          send({ type: 'settings', patch: { wallSuite } })
        }} />
        <div className="wall-utilities">
          <div className="browse-tools">
            <div className="wall-search">
              <Search size={15} aria-hidden />
              <input
                ref={input}
                aria-keyshortcuts={findKeys}
                onFocus={() => setIndexOpen(false)}
                {...hint}
                data-tip={!query ? hint['aria-description'] : undefined}
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.repeat || (e.key !== 'Enter' && e.key !== 'ArrowDown'))
                    return
                  e.preventDefault()
                  controls.current?.first(e.key === 'Enter')
                }}
              />
              <FieldClear
                visible={!!query}
                label={en ? 'Clear search' : '清空搜索'}
                size={14}
                onClear={() => search('')}
              />
            </div>
            {t && (
              <button
                className="wall-locate"
                aria-label={en ? 'Locate current song' : '定位当前歌曲'}
                data-tip={en ? 'Locate current song' : '定位当前歌曲'}
                onClick={() => {
                  setIndexOpen(false)
                  if (!controls.current?.hasCurrent) {
                    search('')
                    if (list && !list.ids.includes(t.id)) {
                      positions?.delete('')
                      searches?.delete('')
                      choose('')
                    }
                  }
                  follow((n) => n + 1)
                }}
              >
                <Icon name="locatePlaying" />
              </button>
            )}
          </div>
          <button ref={indexButton} className="btn wall-index-toggle" aria-expanded={indexOpen}
            onClick={() => setIndexOpen(!indexOpen)}>
            <Icon name="wallIndex" size={17} />{indexLabel}
          </button>
        </div>
      </div>
      <div className="wall-body">
      <div className="wall-stage" inert={indexOpen} aria-hidden={indexOpen}>
      <Reveal mode="overlay" className="wall-backdrop">{p.wallSuite==='bravais' && p.wallLyrics && line?.text &&
        <span aria-hidden data-blur={p.wallBlur}>{line.text}</span>}</Reveal>
      <div className="browse-hero scroll" data-material={p.wallClear?'clear':p.wallStyle}
        inert={!!folded} aria-hidden={!!folded}>
        {t && (
          <div
            {...imageAction(t.cover,t.title,en)}
            className="browse-art"
            ref={hero}
            key={s.current}
            aria-haspopup="menu"
            onContextMenu={(e) => {
              e.preventDefault()
              context({
                x: e.clientX,
                y: e.clientY,
                origin: e.currentTarget,
                track: t,
                entry: s.current,
                play: () => send({ type: 'toggle' })
              })
            }}
          >
            <AlbumArt track={t} large />
          </div>
        )}
        <div className="browse-text">
          {t ? (
            <>
              <div className="browse-status">
                <span data-playing={s.playing}>
                  {s.playing ? (en ? 'Now playing' : '正在播放') : (en ? 'Paused' : '已暂停')}
                </span>
                {actions}
              </div>
              <div className="browse-title">
                <strong tabIndex={0} data-tip={t.title}>{t.title}</strong>
              </div>
              <div className="browse-meta" data-tip={trackByline(t)}>
                {credits}
              </div>
              {line?.text && (
                <div className="browse-lyric" key={at}>
                  <b>{rubyText(line)}</b>
                  <span>{second}</span>
                </div>
              )}
            </>
          ) : (
            <strong>{en ? 'Choose a song' : '选择一首歌曲'}</strong>
          )}
        </div>
      </div>
      <Reveal className="wall-spine" mode="overlay">{folded === 1 &&
        <button data-tip={t?.title || label} onClick={() => setFold(0)}
          aria-label={en ? 'Expand spine' : '展开书脊'}>
          {t?.title || label}
        </button>}</Reveal>
      <Wall
        positions={positions}
        searches={searches}
        controls={controls}
        locate={locate}
        key={list?.id || ''}
        query={term}
        {...tracks}
        collection={list?.id || ''}
        s={s}
        en={en}
        send={chooseTrack}
        context={context}
      />
      </div>
      </div>
      <Reveal className="wall-scrim" mode="overlay">
        {indexOpen && <div aria-hidden onClick={closeIndex} />}
      </Reveal>
      <Reveal className="wall-drawer" mode="overlay">
        {indexOpen && <WallIndex collection={list?.id || ''} en={en} s={s} send={chooseTrack}
          remember={!!positions} cancelReorder={cancelReorder} close={closeIndex} />}
      </Reveal>
      {menu && (
        <CoverMenu menu={menu} s={s} send={send} en={en} open={open} close={() => context(undefined)} />
      )}
    </section>
  )
}
