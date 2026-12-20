import {
  useLayoutEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
  type MouseEvent,
  type KeyboardEvent
} from 'react'
import { useQueueWindow } from './queueWindow'
import { Check, ChevronDown, Clock3, Ellipsis, ListEnd, ListRestart, ListStart, Redo2, Save, SkipForward, Undo2, X, Filter, LocateFixed, RotateCcw, Disc3, CircleAlert, MicVocal, Search, SquareCheck } from 'lucide-react'
import { active, duration, type Track } from '../../../../shared/model'
import { sourceName } from '../../../../shared/catalogue'
import type { QueueCommand } from '../../../../core/queueEdits'
import { selectRows } from '../../../../core/queueView'
import { queueMatcher, queueTextSearch, parseQueue } from '../commands/commandSyntax'
import { Btn, type Shared } from '../../App'
import { Icon } from '../../ui/Controls'
import { ActionSwitch } from '../../ui/Disclosure'
import { PopupMenu, Submenu, useDialogFocus } from '../../ui/Popups'
import { askUser } from '../../ui/DecisionDialog'
import { TrackCells, trackHeight, visiblePlays } from '../tracks/TrackRow'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './queue.css'

type Tab = 'plan' | 'all' | 'played'
type Action = QueueCommand['action']
type Props = Pick<Shared, 's' | 'en' | 'send' | 'open'>
export type QueueContext = {
  tab: Tab
  review?: 'source' | 'versions' | 'issues'
  query: string
  filter: boolean
  selected: string[]
  cursor: string
  anchor: string
  top: string
  offset: number
}
type Expansion = (view: QueueContext) => void
export type QueueControls = {
  count: number
  selected: number
  filter: (text: string) => void
  selectAll: () => void
  invert: () => void
  clear: () => void
  play: () => void
  append: () => void
  insert: () => void
  like: () => void
  remove: () => void
  jot: () => void
  visible: (action: 'play' | 'append' | 'insert') => void
  saveSort: () => void
  filtered: boolean
}

export function Queue(props: Props & { expand: Expansion }) {
  const panel = useDialogFocus<HTMLElement>('queue', '.queue-trigger')
  useLayoutEffect(() => {
    // The cinema toolbar sits at the top. Audio controls sit at the bottom.
    const box = panel.current!
    const surface = box.parentElement!
    function layout() {
      const trigger = [...document.querySelectorAll<HTMLElement>('.queue-trigger')].find(
        (b) => b.offsetWidth
      )
      const area = surface.getBoundingClientRect()
      const rect = trigger?.getBoundingClientRect()
      const w = surface.clientWidth
      const h = surface.clientHeight
      const right = rect ? rect.right - area.left : w - 12
      const above = rect ? rect.top - area.top - 12 : h - 12
      const below = rect ? rect.bottom - area.top + 12 : 12
      const down = h - below > above
      const edge = Math.max(12, down ? below : h - above)
      const space = h - edge - 12
      const inset = space < 230 ? 12 : edge
      box.style.left = Math.max(12, Math.min(w - box.offsetWidth - 12, right - box.offsetWidth)) + 'px'
      box.style.top = down ? inset + 'px' : 'auto'
      box.style.bottom = down ? 'auto' : inset + 'px'
      box.style.maxHeight = Math.max(0, h - inset - 12) + 'px'
      box.dataset.anchor = down ? 'above' : 'below'
    }
    layout()
    const observer = new ResizeObserver(layout)
    observer.observe(surface)
    for (const button of document.querySelectorAll('.queue-trigger')) observer.observe(button)

    return () => observer.disconnect()
  }, [!!active(props.s)?.video])
  return (
    <div
      className="backdrop queue-screen"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault()
          props.open('')
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={props.en ? 'Play queue' : '播放队列'}
        ref={panel}
        tabIndex={-1}
        className="queue-panel queue-shell"
      >
        <QueueBoard {...props} />
      </section>
    </div>
  )
}

type BoardProps = Props & {
  expand?: Expansion
  initial?: QueueContext
  locate?: boolean
  api?: Ref<QueueControls>
  onJot?: (ids: string[]) => void
  comments?: (t: Track) => void
  details?: (track: Track, what: 'artist' | 'album') => void
}
const toKeys = (values: string[]) => Array.from(new Set(values))
const groupHeight = 24
const modes = ['单曲播放', '单曲循环', '顺序播放', '列表循环', '随机播放']
const english = ['Play once', 'Repeat one', 'In order', 'Repeat all', 'Shuffle']
const modeIcon = ['endAfterTrack', 'repeatOne', 'sequence', 'repeat', 'shuffle'] as const

function highlight(text: string, value: string) {
  const part = value
    .trim()
    .split(/\s+/)
    .find((w) => w && !/^[@#]/.test(w) && text.toLocaleLowerCase().includes(w.toLocaleLowerCase()))
  if (!part) return text
  const i = text.toLocaleLowerCase().indexOf(part.toLocaleLowerCase())
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + part.length)}</mark>
      {text.slice(i + part.length)}
    </>
  )
}

// Reopening the drawer, expanding it or undoing an edit can use the same
// immutable occurrence array. A new catalog or display preference invalidates it.
function indexRows({ queue, tracks, prefs }: Props['s']) {
  const all: string[] = [], missing: string[] = []
  const byKey = new Map<string, { i: number; track: Track }>()
  const ids = new Set<string>()
  // Prefix totals let sequential queues advance without a second pass over
  // all metadata. Other orders and explicit selections use exact key lookup.
  const seconds = new Float64Array(queue.length + 1)
  const unknowns = new Uint32Array(queue.length + 1)
  let hasPlays = false
  for (const { key, id } of queue) {
    const track = tracks[id]
    byKey.set(key, { track, i: all.length })
    all.push(key)
    ids.add(id)
    if (track?.missing) missing.push(key)
    const n = all.length
    const duration = track?.duration
    const valid = duration && duration > 0
    seconds[n] = seconds[n - 1] + (valid ? duration : 0)
    unknowns[n] = unknowns[n - 1] + (valid ? 0 : 1)
    if (track && !hasPlays && visiblePlays(track, prefs) != null) hasPlays = true
  }
  function totals(keys: string[]) {
    const offset = all.length - keys.length
    if (offset >= 0 && (keys === all || keys.every((key, i) => key === all[offset + i])))
      return [seconds[all.length] - seconds[offset], unknowns[all.length] - unknowns[offset]]
    let sum = 0, unknown = 0
    for (const key of keys) {
      const duration = byKey.get(key)?.track?.duration
      if (duration && duration > 0) sum += duration
      else unknown++
    }
    return [sum, unknown]
  }
  return { all, byKey, totals, dup: all.length - ids.size, missing, hasPlays, tracks, show: prefs.showSongPlays }
}
const rowIndexes = new WeakMap<Props['s']['queue'], ReturnType<typeof indexRows>>()
function rowsFor(s: Props['s']) {
  const cached = rowIndexes.get(s.queue)
  if (cached && cached.tracks === s.tracks && cached.show === s.prefs.showSongPlays) return cached
  const rows = indexRows(s)
  rowIndexes.set(s.queue, rows)
  return rows
}

export function QueueBoard({
  s,
  en,
  send,
  open,
  expand,
  initial,
  locate,
  api,
  onJot,
  comments,
  details
}: BoardProps) {
  const full = !expand
  const cn = (a: string, b: string) => (en ? b : a)
  const { queue, tracks, current, prefs, queueView: view } = s
  const mode = prefs.mode,
    video = !!active(s)?.video,
    single = mode === 100 || mode === 101
  const now = active(s),
    modeGlyph = modeIcon[mode - 100] ?? 'endAfterTrack'
  const size = trackHeight(prefs.compact)
  const list = useRef<HTMLDivElement>(null),
    search = useRef<HTMLInputElement>(null),
    root = useRef<HTMLDivElement>(null)
  const [review, inspect] = useState<QueueContext['review']>(initial?.review)
  const [tab, changeTab] = useState<Tab>(initial?.tab ?? (full ? 'all' : 'plan'))
  const setTab = (id: Tab, kind?: QueueContext['review']) => {
    inspect(kind)
    changeTab(id)
  }
  const [query, find] = useState(initial?.query ?? ''),
    [filter, only] = useState(initial?.filter ?? false)
  const [cursor, point] = useState(initial?.cursor ?? current),
    [chosen, select] = useState<string[]>(initial?.selected ?? [])
  const [menu, popup] = useState<{
    x: number
    y: number
    key?: string
    type: 'row' | 'edit' | 'mode' | 'saved'
  }>()
  const [naming, namePanel] = useState(false),
    [name, text] = useState('')
  const [drop, over] = useState<{ key: string; after: boolean }>(),
    drag = useRef<string[]>([])
  const anchor = useRef(initial?.anchor ?? ''),
    capture = useRef(false)
  const { all, byKey, totals, dup, missing, hasPlays } = rowsFor(s)
  const pins = useMemo(() => new Set(view?.pins), [view?.pins])
  const tails = useMemo(() => new Set(view?.tail), [view?.tail])
  const bad = useMemo(() => new Set(missing.concat(view?.failed ?? [])), [missing, view?.failed])
  const liked = useMemo(() => new Set(s.lists.find((l) => l.id === 'liked')?.ids), [s.lists])
  const played = useMemo(
    () => toKeys((view?.played ?? []).slice().reverse()).filter((k) => byKey.has(k)),
    [view?.played, byKey]
  )
  const upcoming = useMemo(() => {
    if (video) return all.slice(all.indexOf(current) + 1).filter((k) => byKey.get(k)?.track?.video)
    return view?.upcoming ?? all.filter((k) => k !== current)
  }, [video, view?.upcoming, all, current, byKey])
  // Group only on request. Keep original occurrence keys, even for different
  // releases with the same title. The preview never merges recordings.
  const reviewRows = useMemo(() => {
    if (!review) return
    const grouped = new Map<string, { label: string; keys: string[]; ids: Set<string> }>()
    const labels = new Map<string, string>()
    for (const { key, id } of queue) {
      const track = tracks[id]
      if (!track || (review === 'issues' && !bad.has(key))) continue
      const title = track.title
        .normalize('NFKC')
        .replace(
          /\s*[(（](?:live|remix|现场|伴奏|翻唱|重制|录音室|演唱会|demo|acoustic)[^()]*[)）]\s*$/iu,
          ''
        )
        .trim()
      const label =
        review === 'versions'
          ? title
          : track.source
            ? sourceName(track.source)
            : cn('本地音乐', 'Local music')
      const code = label.toLocaleLowerCase().replace(/\s+/g, ' ')
      const group = grouped.get(code) ?? { label, keys: [] as string[], ids: new Set<string>() }
      group.keys.push(key)
      group.ids.add(id)
      grouped.set(code, group)
    }
    for (const group of grouped.values()) {
      if (review === 'versions' && group.ids.size < 2) continue
      for (const key of group.keys) labels.set(key, group.label)
    }
    return { labels, keys: Array.from(labels.keys()) }
  }, [review, queue, tracks, en, bad])
  const base = reviewRows?.keys ?? (tab === 'played' ? played : tab === 'all' ? all : upcoming)
  const needle = query.trim(),
    parsed = useMemo(() => parseQueue(query), [query])
  const matchText = useMemo(() => queueTextSearch(byKey), [byKey])
  const matches = useMemo(() => {
    if (!needle || parsed.invalid || parsed.action) return []
    const match = queueMatcher(parsed)
    if (/^#\d+$/.test(parsed.query)) {
      const key = all[Number(parsed.query.slice(1)) - 1]
      const row = byKey.get(key)
      return row?.track && match(row.track, row.i) && (base === all || base.includes(key)) ? [key] : []
    }
    if (!parsed.artist && !parsed.album && parsed.query) return matchText(base, parsed.query)
    return base.filter((k) => {
      const row = byKey.get(k)
      return row?.track && match(row.track, row.i)
    })
  }, [all, byKey, base, parsed, needle, matchText])
  const hits = useMemo(() => new Set(matches), [matches])
  const keys = filter && needle ? matches : base
  const groupAt = useMemo(() => {
    const headings = new Map<number, string>()
    if (!reviewRows && (tab !== 'plan' || video)) return headings
    const label = (k: string) =>
      reviewRows
        ? reviewRows.labels.get(k)!
        : pins.has(k)
          ? cn('手动点播', 'Requests')
          : tails.has(k)
            ? cn('队尾', 'End of queue')
            : mode === 104
              ? prefs.shuffleRoundNoRepeat
                ? cn('本轮随机', 'This shuffle round')
                : cn('本次抽取', 'Next draw')
              : cn('按队列顺序', 'In order')
    if (!reviewRows && !pins.size && !tails.size && keys.length) {
      headings.set(0, label(keys[0]) + ' · ' + keys.length)
      return headings
    }
    for (let i = 0; i < keys.length;) {
      const start = i,
        group = label(keys[i])
      do {
        i++
      } while (i < keys.length && label(keys[i]) === group)
      headings.set(start, group + ' · ' + (i - start))
    }
    return headings
  }, [keys, pins, tails, tab, mode, en, prefs.shuffleRoundNoRepeat, video, reviewRows])
  const v = useQueueWindow(list, keys.length, size, groupAt, groupHeight)
  const exists = byKey
  const picked = useMemo(() => new Set(chosen.filter((k) => exists.has(k))), [chosen, exists])
  const selected = useMemo(() => picked.size ? keys.filter((k) => picked.has(k)) : [], [keys, picked])
  const selectedIds = useMemo(() => selected.map((k) => byKey.get(k)!.track.id), [selected, byKey])
  const index = useMemo(() => keys.indexOf(cursor), [keys, cursor])
  const indexBefore = useRef(0)
  const hit = matches.indexOf(cursor)
  const isSearching = !!needle
  const [known, unknown] = useMemo(
    () => totals(selected.length ? selected : base), [base, totals, selected]
  )
  const randomOpen = mode === 104 && !prefs.shuffleRoundNoRepeat && !video
  const edit = (action: Action, keys?: string[], extra?: Partial<QueueCommand>) => {
    send({ type: 'queueEdit', action, version: view?.version, keys, ...extra })
  }
  const pick = (key: string, shift = false, toggle = false) => {
    if (!key) return
    point(key)
    const next = selectRows(keys, key, anchor.current, selected, shift, toggle)
    if ((shift || toggle) && picked.size > selected.length) {
      const visible = new Set(keys)
      select(chosen.filter((k) => exists.has(k) && !visible.has(k)).concat(next))
    } else select(next)
    if (!shift) anchor.current = key
  }
  const reveal = (key: string, center = true) => {
    const i = keys.indexOf(key)
    if (i < 0) return
    point(key)
    v.scrollToIndex(i, { align: center ? 'center' : 'auto' })
  }
  const go = (step: number) => {
    if (!matches.length) return
    reveal(matches[hit < 0 ? 0 : (hit + matches.length + step) % matches.length])
  }
  const invert = () => select(keys.filter((k) => !picked.has(k)))
  const clear = () => {
    select([])
    anchor.current = ''
    list.current?.focus({ preventScroll: true })
  }
  const run = (action: Action, group = selected) => {
    if (!group.length) return
    edit(action, group)
    if (action === 'remove') {
      const removed = new Set(group)
      select(chosen.filter((k) => !removed.has(k)))
    }
  }
  const move = (group: string[], key: string, after: boolean) => {
    if (review || !key || group.includes(key) || (!!needle && filter)) return
    if (tab === 'plan') {
      const chosen = new Set(group)
      const ordered = upcoming.filter((k) => !chosen.has(k))
      const pos = ordered.indexOf(key) + Number(after)
      if (pos === upcoming.indexOf(group[0]) && group.every((k, i) => upcoming[pos + i] === k)) return
      const priority = ordered.slice(0, pos).concat(group)
      edit('next', priority.concat(ordered.slice(pos).filter((k) => pins.has(k))))
    } else edit(after ? 'after' : 'before', group, { anchor: key })
    point(group[0])
    select(group)
  }
  const locateCurrent = () => {
    find('')
    only(false)
    setTab('all')
    point(current)
    if (tab === 'all' && !review && !needle) reveal(current)
    else capture.current = true
    list.current?.focus({ preventScroll: true })
  }
  const input = (val: string) => {
    find(val)
    if (!val) only(false)
  }
  const focusSearch = () => {
    search.current?.focus()
    search.current?.select()
  }
  useLayoutEffect(() => {
    list.current?.focus({ preventScroll: true })
    const first = initial?.top ? keys.indexOf(initial.top) : -1
    if (first >= 0) {
      const before = [...groupAt.keys()].filter((i) => i < first).length
      v.scrollToOffset(first * size + before * groupHeight + (initial?.offset ?? 0))
    } else if (index >= 0) v.scrollToIndex(index, { align: 'center' })
    if (locate) locateCurrent()
  }, [])
  useLayoutEffect(() => {
    if (capture.current && tab === 'all' && !needle && current) {
      reveal(current)
      capture.current = false
    }
    if (index >= 0) indexBefore.current = index
    else if (keys.length) point(keys[Math.min(keys.length - 1, indexBefore.current)])
    else if (cursor) point('')
  }, [keys, cursor, tab, current, index, needle])
  const firstQuery = useRef(true)
  useLayoutEffect(() => {
    if (firstQuery.current) {
      firstQuery.current = false
      if (initial) return
    }
    if (needle && matches.length) reveal(matches[0])
  }, [needle, tab, filter])
  useLayoutEffect(() => {
    if (locate) locateCurrent()
  }, [locate])
  useLayoutEffect(() => {
    if (menu?.key && !exists.has(menu.key)) popup(undefined)
  }, [exists, menu?.key])
  const controls = useRef<QueueControls | null>(null)
  useImperativeHandle(api, () => {
    const commands: QueueControls = {
      count: keys.length,
      selected: selected.length,
      filter: input,
      selectAll: () => select(keys),
      invert,
      clear,
      play: () => {
        if (selected[0]) send({ type: 'select', id: selected[0] })
      },
      append: () => run('tail'),
      insert: () => run('next'),
      like: () => send({ type: 'like', ids: selectedIds }),
      remove: () => run('remove'),
      jot: () => onJot?.(selectedIds),
      saveSort: () => {},
      filtered: !!needle || !!review,
      visible: (action) => {
        if (action === 'play' && keys[0]) send({ type: 'select', id: keys[0] })
        else run(action === 'insert' ? 'next' : 'tail', keys)
      }
    }
    return Object.assign((controls.current ??= commands), commands)
  })
  function handoff() {
    const y = list.current?.scrollTop ?? 0
    const top = v.getVirtualItems().find((row) => row.end > y)
    expand?.({
      tab,
      query,
      filter,
      review,
      selected: chosen,
      cursor,
      anchor: anchor.current,
      top: keys[top?.index ?? 0],
      offset: y - (top?.start ?? 0)
    })
  }
  function show(e: MouseEvent, type: NonNullable<typeof menu>['type']) {
    const rect = e.currentTarget.getBoundingClientRect()
    popup({ type, x: rect.right, y: rect.bottom })
  }
  function rowMenu(k: string, x: number, y: number) {
    if (!picked.has(k)) pick(k)
    popup({ type: 'row', key: k, x, y })
  }
  const menuTrack = menu?.key ? byKey.get(menu.key)?.track : undefined
  const group = menu?.key && picked.has(menu.key) ? selected : menu?.key ? [menu.key] : selected
  const ids = group.map((k) => byKey.get(k)?.track?.id).filter((id): id is string => !!id)
  const allLiked = menu?.type === 'row' && ids.length > 0 && ids.every((id) => liked.has(id))
  async function confirmClear() {
    const result = await askUser({
      kind: 'remove',
      title: cn('停止播放并清空队列？', 'Stop and clear the queue?'),
      description: cn(
        '将移出 ' + all.length + ' 项，保留音乐文件。撤销会恢复至暂停状态。',
        'Remove ' + all.length + ' entries. Files are kept. Undo restores paused playback.'
      ),
      confirm: cn('停止并清空', 'Stop and clear')
    })
    if (result === 'confirm') edit('clear')
  }
  function keyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229 || menu) return
    const mod = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase()
    if (k === 'escape') {
      if (naming) namePanel(false)
      else if (query) input('')
      else if (picked.size) clear()
      else if (review) setTab('all')
      else if (!full) open('')
      else return
    } else if (mod && k === 'f') focusSearch()
    else if (e.target instanceof HTMLInputElement) return
    else if (mod && (k === 'z' || k === 'y')) edit(k === 'y' || e.shiftKey ? 'redo' : 'undo')
    else if (e.target !== list.current) return
    else if (mod && k === 'a') select(keys)
    else if (mod && k === 'i') invert()
    else if (k === 'enter' && index >= 0) send({ type: 'select', id: cursor })
    else if (k === ' ' && index >= 0) pick(cursor, e.shiftKey, true)
    else if (k === 'delete') run('remove')
    else if ((k === 'contextmenu' || (k === 'f10' && e.shiftKey)) && index >= 0) {
      const rect =
        list.current?.querySelector('[data-index="' + index + '"]')?.getBoundingClientRect() ??
        list.current!.getBoundingClientRect()
      rowMenu(cursor, rect.left + 40, rect.top + 22)
    } else if (['arrowdown', 'arrowup', 'home', 'end'].includes(k)) {
      const d = k === 'arrowup' ? -1 : 1
      if (e.altKey && selected.length && tab !== 'played') {
        const edge = keys.indexOf(d < 0 ? selected[0] : selected[selected.length - 1])
        if (keys[edge + d]) {
          move(selected, keys[edge + d], d > 0)
          v.scrollToIndex(edge + d, { align: 'auto' })
        }
      } else {
        const i =
          k === 'home'
            ? 0
            : k === 'end'
              ? keys.length - 1
              : Math.min(keys.length - 1, Math.max(0, index + d))
        if (keys[i]) {
          if (e.shiftKey) pick(keys[i], true)
          else {
            anchor.current = keys[i]
            point(keys[i])
          }
          reveal(keys[i], false)
        }
      }
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  const tabs: [Tab, string][] = [
    ['plan', cn('接下来', 'Up next')],
    ['all', cn('全部', 'All')],
    ['played', cn('已播', 'Played')]
  ]
  const stop = s.tools?.remainingTracks === 1
  const loop = s.tools?.a != null && s.tools.b != null
  const heard = useMemo(() => {
    const counts = new Map<string, number>()
    for (const key of view?.played ?? []) counts.set(key, (counts.get(key) ?? 0) + 1)
    return counts
  }, [view?.played])
  const strategy = loop
    ? cn('A–B 循环中', 'A–B loop')
    : stop
      ? cn('本曲结束后停止', 'Stop after this track')
      : video
        ? ({
            next: cn('连续观看', 'Play next video'),
            repeat: cn('视频循环', 'Repeat video'),
            stop: cn('播完停止', 'Stop after video')
          }[prefs.videoMode] ?? '')
        : view?.retire
          ? cn('播完移出', 'Remove after playing')
          : view?.once
            ? cn('本次接着播', 'Continue once')
            : mode === 100
              ? cn('本曲结束后停止', 'Play once')
              : mode === 101
                ? cn('单曲循环中', 'Repeat one')
                : !upcoming.length && mode === 102
                  ? cn('播完停止', 'End of queue')
                  : !upcoming.length && all.length
                    ? cn('下一轮', 'Next round')
                    : cn('正在播放', 'Now playing')
  const nextKey = video ? upcoming[0] : view?.next
  const next = nextKey && byKey.get(nextKey)?.track
  const time =
    (unknown ? cn('至少 ', '≥ ') : '') +
    (known ? duration(known) : '0:00') +
    (unknown ? ' · ' + unknown + cn(' 首待定', ' unknown') : '')
  const other = picked.size - selected.length
  const title = cn('播放队列', 'Play queue')
  const editMenu = cn('整理队列', 'Manage queue')
  const renderRows = v.getVirtualItems()
  return (
    <div className={'queue-board' + (full ? ' queue-full' : '')} ref={root} onKeyDown={keyDown}>
      <div className="row queue-heading">
        <h2>{title}</h2>
        <span className="muted">{all.length}</span>
        <span className="grow" />
        {!video && (
          <button
            className="qb-mode"
            aria-haspopup="menu"
            onClick={(e) => show(e, 'mode')}
            title={cn('切换播放模式', 'Playback mode')}
          >
            <Icon name={modeGlyph} />
            <span>{(en ? english : modes)[mode - 100]}</span>
            <ChevronDown />
          </button>
        )}
        <button
          className="btn"
          title={editMenu}
          aria-label={editMenu}
          aria-haspopup="menu"
          onClick={(e) => show(e, 'edit')}
        >
          <Ellipsis />
        </button>
        {expand && (
          <>
            <Btn title={cn('打开完整队列', 'Open full queue')} click={handoff}>
              <Icon name="expandQueue" />
            </Btn>
            <Btn title={cn('关闭队列', 'Close queue')} click={() => open('')}>
              <Icon name="close" />
            </Btn>
          </>
        )}
      </div>
      {now && (
        <div className="qb-now">
          <img
            src={now.cover || fallback}
            alt=""
            onError={(e) => {
              e.currentTarget.onerror = null
              if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback
            }}
          />
          <div className="grow">
            <small>
              <span className="qb-wave" aria-hidden="true">
                ▥
              </span>{' '}
              {s.error ? cn('播放失败', 'Playback failed') : !s.playing ? cn('已暂停', 'Paused') : strategy}
            </small>
            <strong data-tip={now.title}>{now.title}</strong>
            <span>
              {[now.artist, now.album, next && tab !== 'plan' ? cn('下一首 ', 'Next ') + next.title : '']
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
          {single && !stop && !loop && !video && (
            <button className="pill qb-once" onClick={() => edit('once')} aria-pressed={!!view?.once}>
              <Icon name={view?.once ? 'cancelOnce' : 'queueOnce'} size={15} />
              {view?.once ? cn('取消接播', 'Cancel') : cn('接播一次', 'Once')}
            </button>
          )}
          {s.error ? (
            <button className="pill" onClick={() => send({ type: 'toggle' })}>
              <RotateCcw />
              {cn('重试', 'Retry')}
            </button>
          ) : (
            <button
              className="qb-skip"
              title={cn('下一首', 'Next') + (next ? ' · ' + next.title : '')}
              aria-label={cn('下一首', 'Next track')}
              onClick={() => send({ type: 'next' })}
            >
              <SkipForward />
              <span>{cn('下一首', 'Next')}</span>
            </button>
          )}
          <button
            className="btn"
            title={cn('定位当前曲目', 'Locate current track')}
            onClick={locateCurrent}
          >
            <LocateFixed />
          </button>
        </div>
      )}
      {naming ? (
        <form
          className="qb-name row"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) {
              edit('save', [], { name: name.trim() })
              namePanel(false)
              text('')
            }
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => text(e.target.value)}
            maxLength={48}
            placeholder={cn('本地队列快照名称', 'Snapshot name')}
            aria-label={cn('快照名称', 'Snapshot name')}
          />
          <button className="pill" type="submit" disabled={!name.trim()}>
            <Icon name="saveSnapshot" size={15} />
            {cn('保存', 'Save')}
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => namePanel(false)}
            aria-label={cn('取消', 'Cancel')}
          >
            <X />
          </button>
        </form>
      ) : (
        <div className="row queue-bar">
          <div className="qb-tabs">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                aria-pressed={tab === id}
                onClick={() => {
                  setTab(id)
                  list.current?.scrollTo(0, 0)
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="filter">
            <Search />
            <input
              ref={search}
              value={query}
              onChange={(e) => input(e.currentTarget.value)}
              placeholder={cn('查找队列', 'Find in queue')}
              aria-label={cn('查找队列', 'Find in queue')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  go(e.shiftKey ? -1 : 1)
                }
              }}
            />
            {isSearching && (
              <>
                <small aria-live="polite">
                  {matches.length ? Math.max(1, hit + 1) + '/' + matches.length : cn('无匹配', 'No match')}
                </small>
                {matches.length > 1 && (
                  <button title={cn('下一个匹配项', 'Next match')} onClick={() => go(1)}>
                    <ChevronDown />
                  </button>
                )}
                <button title={cn('清除查找', 'Clear search')} onClick={() => input('')}>
                  <X />
                </button>
              </>
            )}
          </div>
          {isSearching && (
            <button
              className="btn"
              title={cn('仅看匹配', 'Matches only')}
              aria-pressed={filter}
              onClick={() => only(!filter)}
            >
              <Filter />
            </button>
          )}
        </div>
      )}
      {review && (
        <button className="qb-note" onClick={() => setTab('all')}>
          {review === 'versions'
            ? cn('疑似重复 · 仅预览', 'Similar versions · preview')
            : review === 'source'
              ? cn('按音源分组', 'By source')
              : cn('失效与缺失', 'Failed or missing')}
          {' · ' + base.length + '　'}
          {cn('退出预览', 'Exit preview')} <Icon name="close" size={14} />
        </button>
      )}
      {isSearching && !matches.length && tab !== 'all' && (
        <button className="qb-note" onClick={() => setTab('all')}>
          <Icon name="queueSearch" size={15} />
          {cn('在全部队列中查找', 'Find in all tracks')}
        </button>
      )}
      <div
        className="queue-list scroll"
        role="grid"
        aria-label={title}
        aria-rowcount={keys.length}
        aria-multiselectable="true"
        tabIndex={0}
        ref={list}
        aria-activedescendant={
          renderRows.some((i) => i.index === index) ? (full ? 'q-page-' : 'q-pop-') + index : undefined
        }
      >
        {!keys.length ? (
          <div className="queue-empty">
            <Icon name="queue" />
            {review && !base.length
              ? cn('没有符合条件的曲目', 'Nothing to review')
              : isSearching && filter
                ? cn('无匹配项', 'No matches')
                : !all.length
                  ? cn('播放队列为空', 'Queue is empty')
                  : tab === 'played'
                    ? cn('还没有已播曲目', 'No previously played tracks')
                    : strategy}
            {all.length > 0 && tab !== 'all' && (
              <button
                className="pill"
                onClick={() => {
                  input('')
                  setTab('all')
                }}
              >
                <Icon name="queue" size={15} />
                {cn('查看全部', 'Show all')}
              </button>
            )}
            {!full && !all.length && (
              <button className="pill" onClick={() => open('')}>
                <Icon name="playerPicker" size={15} />
                {cn('返回选歌', 'Browse music')}
              </button>
            )}
          </div>
        ) : (
          <div style={{ height: v.getTotalSize(), position: 'relative' }}>
            {renderRows.map(({ index: i, start }, slot) => {
              const heading = groupAt.get(i)
              const key = keys[i],
                row = byKey.get(key),
                track = row?.track
              if (!track) return null
              const on = key === current,
                p = picked.has(key),
                pin = pins.has(key)
              const status =
                (s.error && on) || bad.has(key)
                  ? cn('失败', 'Failed')
                  : on
                    ? cn('当前', 'Current')
                    : key === nextKey
                      ? cn('下一首', 'Next')
                      : pin
                        ? cn('点播', 'Priority')
                        : tails.has(key)
                          ? cn('队尾', 'Last')
                          : heard.has(key)
                            ? cn('已播', 'Played') + (heard.get(key)! > 1 ? ' ×' + heard.get(key) : '')
                            : ''
              const movable = !review && tab !== 'played' && !(filter && needle)
              return (
                <div
                  key={v.fast ? 'scroll-' + slot : key}
                  role="row"
                  aria-rowindex={i + 1}
                  data-index={i}
                  data-key={key}
                  aria-label={[i + 1, heading, track.title, track.artist, status]
                    .filter(Boolean)
                    .join(' · ')}
                  id={(full ? 'q-page-' : 'q-pop-') + i}
                  data-track={track.title}
                  aria-selected={p}
                  aria-current={on}
                  data-focus={key === cursor || undefined}
                  data-hit={(key === cursor && hits.has(key)) || undefined}
                  data-placement={drop?.key === key ? (drop.after ? 'after' : 'before') : undefined}
                  className={'queue-entry' + (p ? ' selected' : '') + (on ? ' current' : '')}
                  style={{
                    transform: 'translateY(' + (start + (heading ? groupHeight : 0)) + 'px)',
                    height: size
                  }}
                  onClick={(e) => {
                    if ((e.target as Element).closest('button,a')) return
                    pick(key, e.shiftKey, e.ctrlKey || e.metaKey)
                    list.current?.focus({ preventScroll: true })
                  }}
                  onDoubleClick={(e) => {
                    if (!(e.target as Element).closest('button,a')) send({ type: 'select', id: key })
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    rowMenu(key, e.clientX, e.clientY)
                  }}
                  draggable={movable}
                  onDragStart={(e) => {
                    drag.current = p ? selected : [key]
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', track.title)
                  }}
                  onDragOver={(e) => {
                    if (!movable || !drag.current.length) return
                    e.preventDefault()
                    const r = e.currentTarget.getBoundingClientRect(),
                      after = e.clientY >= r.top + r.height / 2
                    if (drop?.key !== key || drop.after !== after) over({ key, after })
                    const box = list.current!.getBoundingClientRect()
                    if (e.clientY < box.top + 28 || e.clientY > box.bottom - 28)
                      list.current!.scrollBy(0, e.clientY < box.top + 28 ? -14 : 14)
                  }}
                  onDragEnd={() => {
                    drag.current = []
                    over(undefined)
                  }}
                  onDrop={(e) => {
                    if (!movable || !drag.current.length) return
                    e.preventDefault()
                    e.stopPropagation()
                    move(drag.current, key, drop?.after ?? false)
                    drag.current = []
                    over(undefined)
                  }}
                >
                  {heading && (
                    <span
                      aria-hidden="true"
                      className="qb-group"
                      style={{ height: groupHeight, top: -groupHeight }}
                    >
                      {heading}
                    </span>
                  )}
                  <div
                    role="gridcell"
                    className={'track track-line item' + (on ? ' current' : '') + (p ? ' selected' : '')}
                    data-extra
                    data-plays={hasPlays || undefined}
                  >
                    <TrackCells
                      deferCover={v.fast}
                      s={s}
                      en={en}
                      track={track}
                      current={on}
                      liked={liked.has(track.id)}
                      selected={p}
                      index={tab === 'all' ? row.i : i}
                      send={(cmd) => {
                        if (cmd.type === 'playMv' && !full) open('')
                        send(cmd)
                      }}
                      play={() => send({ type: 'select', id: key })}
                      more={(x, y) => rowMenu(key, x, y)}
                      queueTitle={hits.has(key) ? highlight(track.title, query) : undefined}
                      queueStatus={
                        status && (
                          <small className={'qb-label' + (bad.has(key) ? ' qb-error' : '')}>{status}</small>
                        )
                      }
                      queueAction={
                        !on &&
                        !video && (
                          <button
                            className="qb-pin"
                            aria-pressed={pin}
                            title={pin ? cn('取消优先', 'Release priority') : cn('下一首播放', 'Play next')}
                            onClick={() => edit(pin ? 'release' : 'next', [key])}
                          >
                            {pin ? <Undo2 /> : <ListStart />}
                          </button>
                        )
                      }
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      <ActionSwitch selected={!!picked.size} className="row queue-foot">
        {picked.size ? (
          <>
            <span className="grow" title={time}>
              {cn('已选 ', 'Selected ') + selected.length}
              {other > 0 ? ' · ' + other + cn(' 项未显示', ' hidden') : ''}
              <span className="qb-clock"> · {time}</span>
            </span>
            <button
              className="btn"
              disabled={!selected.length}
              title={cn('批量操作', 'Selection actions')}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect()
                rowMenu(selected[0], box.left, box.top)
              }}
            >
              <Ellipsis />
            </button>
            <button className="pill" onClick={clear} title={cn('取消选择', 'Deselect')}>
              <X />
              {cn('取消选择', 'Deselect')}
            </button>
            <button className="pill" disabled={!selected.length} onClick={() => run('next')}>
              <ListStart />
              {cn('下一首', 'Next')}
            </button>
            <button
              className="pill"
              disabled={!selected.some((k) => k !== current)}
              onClick={() => run('remove')}
            >
              <Icon name={selected.includes(current) ? 'queueKeepOnly' : 'queueRemove'} />
              {selected.includes(current)
                ? cn('移出其余 ' + (selected.length - 1) + ' 项', 'Remove others')
                : cn('移出队列', 'Remove')}
            </button>
          </>
        ) : (
          <>
            <span className="grow" role="status">
              {drop
                ? cn('移动 ', 'Move ') +
                  drag.current.length +
                  (tab === 'plan' ? cn(' 项至优先播放', ' to priority') : cn(' 项', ' entries'))
                : randomOpen && tab === 'plan'
                  ? cn('其余随机播放', 'Remaining tracks random')
                  : keys.length + cn(' 首 · ', ' tracks · ') + time}
            </span>
            <Btn
              title={cn('撤销队列修改', 'Undo queue change')}
              disabled={!s.canUndo}
              click={() => edit('undo')}
            >
              <Undo2 />
            </Btn>
            <Btn
              title={cn('重做队列修改', 'Redo queue change')}
              disabled={!view?.canRedo}
              click={() => edit('redo')}
            >
              <Redo2 />
            </Btn>
          </>
        )}
      </ActionSwitch>
      {menu && (
        <PopupMenu anchor={menu} label={editMenu} close={() => popup(undefined)} cls="qb-menu">
          {menu.type === 'mode' ? (
            <>
              {modes.map((m, i) => {
                const modeName = modeIcon[i]
                return (
                  <button
                    key={m}
                    role="menuitem"
                    onClick={() => send({ type: 'settings', patch: { mode: i + 100 } })}
                  >
                    <Icon name={modeName} />
                    {en ? english[i] : m}
                    {mode === i + 100 && <Check />}
                  </button>
                )
              })}
              {mode === 104 && (
                <button role="menuitem" onClick={() => edit('shuffle')}>
                  <Icon name="queueShuffle" />
                  {cn('重新随机待播', 'Reshuffle upcoming')}
                </button>
              )}
            </>
          ) : menu.type === 'row' ? (
            <>
              {group.length === 1 && menuTrack && (
                <button role="menuitem" onClick={() => send({ type: 'select', id: group[0] })}>
                  <Icon name="play" />
                  {cn('播放', 'Play')}
                </button>
              )}
              {group.some((k) => k !== current) && (
                <>
                  <button role="menuitem" onClick={() => run('next', group)}>
                    <Icon name="playNext" />
                    {cn('下一首播放', 'Play next')}
                  </button>
                  <button role="menuitem" onClick={() => run('pinLast', group)}>
                    <Icon name="append" />
                    {cn('加到点播末尾', 'End of requests')}
                  </button>
                  <button role="menuitem" onClick={() => run('tail', group)}>
                    <ListEnd />
                    {cn('移至队尾', 'Move to end')}
                  </button>
                  {group.some((k) => pins.has(k) || tails.has(k)) && (
                    <button role="menuitem" onClick={() => run('release', group)}>
                      <Undo2 />
                      {cn('取消优先或延后', 'Release priority or delay')}
                    </button>
                  )}
                </>
              )}
              {group.length === 1 && group[0] === current && !video && (
                <>
                  <button role="menuitem" onClick={() => edit('done')}>
                    <Clock3 />
                    {view?.retire
                      ? cn('取消播完移出', 'Keep after playing')
                      : cn('播完移出', 'Remove after playing')}
                  </button>
                  <button role="menuitem" onClick={() => edit('skip')}>
                    <SkipForward />
                    {cn('立即移出并切歌', 'Remove and skip')}
                  </button>
                </>
              )}
              {menuTrack?.source && group.length === 1 && group[0] === current && !video && (
                <button role="menuitem" onClick={() => open('sourceChoice')}>
                  <Icon name="sourceSwitch" />
                  {cn('选择播放版本', 'Switch source')}
                </button>
              )}
              {menuTrack && !menuTrack.source && group.length === 1 && bad.has(group[0]) && (
                <button
                  role="menuitem"
                  onClick={() => {
                    const job = s.jobs.find((j) => j.trackId === menuTrack.id && j.kind !== 'lyrics')
                    send(job ? { type: 'relinkDownload', id: job.id } : { type: 'relinkFolder' })
                  }}
                >
                  <Icon name="linkFile" />
                  {cn('重新定位文件', 'Relink file')}
                </button>
              )}
              {group.some((k) => bad.has(k)) && (
                <button
                  role="menuitem"
                  onClick={() =>
                    edit(
                      'retry',
                      group.filter((k) => bad.has(k))
                    )
                  }
                >
                  <Icon name="queueRetry" />
                  {cn('重试失败项', 'Retry failed tracks')}
                </button>
              )}
              <button role="menuitem" onClick={() => send({ type: 'like', ids })}>
                <Icon name={allLiked ? 'favorited' : 'favorite'} />
                {allLiked ? cn('取消收藏', 'Unlike') : cn('收藏', 'Favorite')}
              </button>
              <Submenu label={cn('加入歌单', 'Add to playlist')} icon="addToPlaylist">
                {s.lists
                  .filter((l) => l.kind === 'local')
                  .map((l) => (
                    <button
                      key={l.id}
                      role="menuitem"
                      onClick={() => send({ type: 'addTo', list: l.id, ids })}
                    >
                      <Icon name="playlistAdd" />
                      <span>{l.title}</span>
                    </button>
                  ))}
              </Submenu>
              {menuTrack && group.length === 1 && (
                <>
                  {details && menuTrack.artist && (
                    <button role="menuitem" onClick={() => details(menuTrack, 'artist')}>
                      <MicVocal aria-hidden />
                      {cn('查看歌手', 'Artist')}
                    </button>
                  )}
                  {details && menuTrack.album && (
                    <button role="menuitem" onClick={() => details(menuTrack, 'album')}>
                      <Disc3 />
                      {cn('查看专辑', 'Album')}
                    </button>
                  )}
                  {comments && menuTrack.source && (
                    <button role="menuitem" onClick={() => comments(menuTrack)}>
                      <Icon name="comment" />
                      {cn('评论', 'Comments')}
                    </button>
                  )}
                  {menuTrack.source && !menuTrack.video && (
                    <button role="menuitem" onClick={() => send({ type: 'download', id: menuTrack.id })}>
                      <Icon name="download" />
                      {cn('下载', 'Download')}
                    </button>
                  )}
                </>
              )}
              {group.some((k) => k !== current) && (
                <button role="menuitem" className="qb-danger" onClick={() => run('remove', group)}>
                  <Icon name={group.includes(current) ? 'queueKeepOnly' : 'queueRemove'} />
                  {group.includes(current)
                    ? cn('移出其余项，保留当前', 'Remove others, keep current')
                    : cn('移出队列', 'Remove from queue')}
                </button>
              )}
            </>
          ) : (
            <>
              <button role="menuitem" disabled={!current} onClick={locateCurrent}>
                <Icon name="locatePlaying" />
                {cn('定位当前曲目', 'Locate current track')}
              </button>
              <button role="menuitem" disabled={!keys.length} onClick={invert}>
                <Icon name="invertSelection" />
                {cn('反选队列', 'Invert selection')}
              </button>
              {other > 0 && (
                <button
                  role="menuitem"
                  onClick={() => {
                    setTab('all')
                    input('')
                  }}
                >
                  <SquareCheck />
                  {cn('显示全部选中项', 'Reveal entire selection')}
                </button>
              )}
              <Submenu label={cn('分组与检查', 'Group and inspect')} icon="queueInspect">
                {(['source', 'versions', 'issues'] as const).map((k) => (
                  <button
                    key={k}
                    role="menuitem"
                    onClick={() => {
                      input('')
                      setTab('all', k)
                      list.current?.scrollTo(0, 0)
                    }}
                  >
                    {k === 'versions' ? <Icon name="compareTracks" /> : k === 'issues' ? <CircleAlert /> : <Icon name="queueSource" />}
                    {k === 'versions'
                      ? cn('预览疑似重复', 'Preview similar versions')
                      : k === 'issues'
                        ? cn('失效与缺失', 'Failed or missing') + ' · ' + bad.size
                        : cn('按音源分组', 'Group by source')}
                  </button>
                ))}
              </Submenu>
              {!!bad.size && (
                <button role="menuitem" onClick={() => edit('retry', [...bad])}>
                  <Icon name="queueRetry" />
                  {cn('重试失败项', 'Retry failed entries')} · {bad.size}
                </button>
              )}
              <button role="menuitem" disabled={!all.length} onClick={() => open('saveQueue')}>
                <Icon name="saveQueue" />
                {cn('队列另存为歌单', 'Save queue as playlist')}
              </button>
              <button
                role="menuitem"
                disabled={!all.length || (view?.saved?.length ?? 0) >= 5}
                onClick={() => namePanel(true)}
              >
                <Save />
                {cn('保存本地快照', 'Save local snapshot')}
              </button>
              {view?.saved?.map((item) => (
                <Submenu key={item} label={item} icon="queueSnapshot">
                  <button role="menuitem" onClick={() => edit('restore', [], { name: item })}>
                    <Icon name="restoreQueue" />
                    {cn('恢复并暂停', 'Restore paused')}
                  </button>
                  <button
                    role="menuitem"
                    onClick={async () => {
                      const ok = await askUser({
                        kind: 'remove',
                        title: cn('删除队列快照？', 'Delete queue snapshot?'),
                        description: item,
                        confirm: cn('删除', 'Delete')
                      })
                      if (ok === 'confirm') edit('forget', [], { name: item })
                    }}
                  >
                    <Icon name="deleteSnapshot" />
                    {cn('删除快照', 'Delete snapshot')}
                  </button>
                </Submenu>
              ))}
              <button role="menuitem" disabled={!dup} onClick={() => edit('dedupe')}>
                <Icon name="deduplicate" />
                {cn('队列去重', 'Deduplicate queue')} · {dup}
              </button>
              <button role="menuitem" disabled={all.length < 2} onClick={() => edit('reverse')}>
                <Icon name="reverse" />
                {cn('队列倒序', 'Reverse queue')}
              </button>
              <button role="menuitem" disabled={!upcoming.length} onClick={() => edit('keep')}>
                <ListRestart />
                {cn('清空待播，保留当前', 'Clear upcoming, keep current')}
              </button>
              <button role="menuitem" className="qb-danger" disabled={!all.length} onClick={confirmClear}>
                <Icon name="queueClear" />
                {cn('停止并清空全部', 'Stop and clear all')}
              </button>
            </>
          )}
        </PopupMenu>
      )}
    </div>
  )
}
