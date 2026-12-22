import { useBrowsePosition, listRows } from '../../ui/useBrowsePosition'
import { timerLabel } from '../../../../core/sleepClock'
import { isRowContent } from '../../ui/rowActions'
import { listDelete, listPrimary } from '../../ui/listKeys'
import { choice, recall, useRecord } from '../../ui/browseMemory'
import { iconHint } from '../../ui/Tooltip'
import {
  useLayoutEffect,
  useSyncExternalStore,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
  type MouseEvent,
  type KeyboardEvent
} from 'react'
import { rowsFor } from './queueRows'
import { useQueueWindow } from './queueWindow'
import { Check, ChevronDown, Filter, Disc3, MicVocal } from 'lucide-react'
import { active, duration, type Track } from '../../../../shared/model'
import { sourceName } from '../../../../shared/catalogue'
import type { QueueCommand } from '../../../../core/queueEdits'
import { selectRows } from '../../../../core/queueView'
import { queueMatcher, parseQueue } from '../commands/commandSyntax'
import { Btn, type Shared } from '../../App'
import { DownloadAll } from '../tracks/DownloadAll'
import { TrackShortcuts, SelectionDownloads } from '../tracks/TrackShortcuts'
import { Icon } from '../../ui/Controls'
import { PageTabs } from '../../ui/PageTabs'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { FieldClear } from '../../ui/Inputs'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { type MenuAnchor, PopupMenu, Submenu, useDialogFocus } from '../../ui/Popups'
import { askUser } from '../../ui/DecisionDialog'
import { TrackCells, trackHeight } from '../tracks/TrackRow'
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
  const memoryKey = full ? 'queue.full' : 'queue.drawer'
  const [tab, changeTab] = useState<Tab>(() => initial?.tab ??
    choice<Tab>('tab', memoryKey, ['all', 'plan', 'played'], full ? 'all' : 'plan'))
  useRecord('tab', memoryKey, tab, !review)
  usePaneMotion(list, tab, useMotion(prefs).lists)
  const setTab = (id: Tab, kind?: QueueContext['review']) => {
    inspect(kind)
    changeTab(id)
  }
  const [query, find] = useState(() => initial?.query ?? recall('text', memoryKey) ?? ''),
    [filter, only] = useState(initial?.filter ?? (!!query && recall('filter', memoryKey) === '1'))
  useRecord('text', memoryKey, query)
  useRecord('filter', memoryKey, filter ? '1' : '')
  const [cursor, setCursor] = useState(initial?.cursor ?? (tab === 'plan' && !video ? view?.upcoming[0] ?? current : current)),
    [chosen, select] = useState<string[]>(initial?.selected ?? [])
  const [menu, popup] = useState<{
    anchor: MenuAnchor
    key?: string
    batch?: boolean
    type: 'row' | 'edit' | 'mode' | 'saved'
  }>()
  const [naming, namePanel] = useState(false),
    [name, text] = useState('')
  const [drop, over] = useState<{ key: string; after: boolean }>(),
    drag = useRef<string[]>([])
  const anchor = useRef(initial?.anchor ?? ''),
    capture = useRef(false)
  const { all, byKey, totals, subscribe, read, matchText } = rowsFor(s)
  const stats = useSyncExternalStore(subscribe, read)
  const { dup, hasPlays } = stats ?? { dup: 0, hasPlays: false }
  const pins = useMemo(() => new Set(view?.pins), [view?.pins])
  const tails = useMemo(() => new Set(view?.tail), [view?.tail])
  const bad = useMemo(() => new Set([...(stats?.missing ?? []), ...(view?.failed ?? [])]), [stats, view?.failed])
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
  // Keep the committed query while the IME is composing a candidate.
  const [draft, compose] = useState<string>()
  const needle = query.trim(),
    parsed = useMemo(() => parseQueue(query), [query])
  const matches = useMemo(() => {
    if (!needle || parsed.invalid || parsed.action) return []
    const match = queueMatcher(parsed)
    if (/^#\d+$/.test(parsed.query)) {
      const key = all[Number(parsed.query.slice(1)) - 1]
      const row = byKey.get(key, Number(parsed.query.slice(1)) - 1)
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
  // Select-all already owns the immutable visible order. Keep that exact
  // snapshot so a later filter or insertion cannot silently select new rows.
  const allPicked = chosen === keys
  const picked = useMemo(() => allPicked
    ? { size: chosen.length, has: (key: string) => chosen.includes(key) }
    : new Set(chosen.filter((k) => exists.has(k))), [allPicked, chosen, exists])
  const selected = useMemo(() => allPicked ? keys :
    picked.size ? keys.filter((k) => picked.has(k)) : [], [allPicked, keys, picked])
  const selectedIds = () => selected.map((k) => byKey.get(k)!.track.id)
  const index = useMemo(() => keys.indexOf(cursor), [keys, cursor])
  const indexBefore = useRef(0)
  const hit = matches.indexOf(cursor)
  const isSearching = !!needle
  const [known, unknown] = useMemo(
    () => stats || (selected.length && selected.length < 4096) ? totals(selected.length ? selected : base) : [0, 0],
    [base, totals, selected, stats]
  )
  const randomOpen = mode === 104 && !prefs.shuffleRoundNoRepeat && !video
  const edit = (action: Action, keys?: string[], extra?: Partial<QueueCommand>) => {
    send({ type: 'queueEdit', action, version: view?.version, keys, ...extra })
  }
  const pendingMatch = useRef<number | undefined>(undefined)
  // A delayed match (including after undoing a reorder) must never override
  // newer keyboard or pointer navigation and scroll the list back.
  const point = (key: string) => {
    window.clearTimeout(pendingMatch.current)
    setCursor(key)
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
    window.clearTimeout(pendingMatch.current)
    if (!matches.length) return
    reveal(matches[hit < 0 ? 0 : (hit + matches.length + step) % matches.length])
  }
  const invert = () => select(allPicked ? [] : keys.filter((k) => !picked.has(k)))
  const clear = () => {
    select([])
    anchor.current = ''
    list.current?.focus({ preventScroll: true })
  }
  const run = (action: Action, group = selected) => {
    if (!group.length) return
    edit(action, group)
    if (action === 'remove') {
      if (group === selected && group.length === chosen.length) select([])
      else {
        const removed = new Set(group)
        select(chosen.filter((k) => !removed.has(k)))
      }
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
  const beforeSearch = useRef<{ tab: Tab; top: number; version?: number } | undefined>(undefined)
  const locateCurrent = () => {
    beforeSearch.current = undefined
    find('')
    only(false)
    setTab('all')
    point(current)
    if (tab === 'all' && !review && !needle) reveal(current)
    else capture.current = true
    list.current?.focus({ preventScroll: true })
  }
  const input = (val: string) => {
    if (!needle && val.trim() && !review && list.current)
      beforeSearch.current = { tab, top: list.current.scrollTop, version: view?.version }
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
  useBrowsePosition(list, !review && !needle && !locate && keys.length ? memoryKey + '.' + tab : '',
    listRows(keys.length, (i) => keys[i], size))
  useLayoutEffect(() => {
    // Restore zero as well as non-zero offsets. A changed queue or tab owns
    // its own bookmark and must not inherit a stale pixel offset.
    const saved = beforeSearch.current
    if (!saved) return
    if (review || saved.tab !== tab || saved.version !== view?.version) beforeSearch.current = undefined
    else if (!needle && list.current) {
      list.current.scrollTop = saved.top
      beforeSearch.current = undefined
    }
  }, [needle, tab, review, view?.version])
  const firstQuery = useRef(true)
  useLayoutEffect(() => {
    if (firstQuery.current) {
      firstQuery.current = false
      if (initial) return
    }
    if (!needle || !matches.length) return
    // Coalesce typing without delaying explicit next/previous or moving focus.
    const first = matches[0]
    pendingMatch.current = window.setTimeout(() => reveal(first, false), 85)
    return () => window.clearTimeout(pendingMatch.current)
  }, [needle, tab, filter, matches[0]])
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
      like: () => send({ type: 'like', ids: selectedIds() }),
      remove: () => run('remove'),
      jot: () => onJot?.(selectedIds()),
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
    if (e.currentTarget instanceof HTMLElement)
      popup(menu?.anchor === e.currentTarget ? undefined : { type, anchor: e.currentTarget })
  }
  function rowMenu(k: string, at: MenuAnchor, batch = false) {
    if (!picked.has(k)) pick(k)
    else if (!batch) point(k)
    popup({ type: 'row', key: k, anchor: at, batch })
  }
  const menuTrack = menu?.key ? byKey.get(menu.key)?.track : undefined
  const group = menu?.key && picked.has(menu.key) ? selected : menu?.key ? [menu.key] : selected
  const ids = useMemo(() => menu?.type === 'row'
    ? group.map((k) => byKey.get(k)?.track?.id).filter((id): id is string => !!id)
    : [], [menu?.type, group, byKey])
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
  function closeNaming() {
    namePanel(false)
    root.current?.querySelector<HTMLButtonElement>('.qb-manage')?.focus({ preventScroll: true })
  }
  function keyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.defaultPrevented || e.nativeEvent.isComposing || e.keyCode === 229 || menu ||
        !e.currentTarget.contains(e.target as Node)) return
    const mod = listPrimary(e.nativeEvent),
      k = e.key.toLowerCase()
    if (k === 'escape') {
      if (naming) closeNaming()
      // The drawer can restore a previous query. Escape belongs to the area
      // the user is operating, not to a filter left in the other control.
      else if (picked.size && list.current?.contains(e.target as Node)) clear()
      else if (query) input('')
      else if (picked.size) clear()
      else if (review) setTab('all')
      else if (!full) open('')
      else return
    } else if (mod && k === 'f') focusSearch()
    else if (e.target instanceof HTMLInputElement) return
    else if ((mod && (k === 'z' || k === 'y')) ||
        (k === 'z' && e.shiftKey && !e.altKey && e.ctrlKey !== e.metaKey))
      edit(k === 'y' || e.shiftKey ? 'redo' : 'undo')
    else if (e.target !== list.current) return
    else if (mod && k === 'a') select(keys)
    else if (mod && k === 'i' && !e.repeat) invert()
    else if (e.ctrlKey || e.metaKey || (e.altKey && k !== 'arrowup' && k !== 'arrowdown')) return
    else if (k === 'enter' && index >= 0 && !e.repeat) send({ type: 'select', id: cursor })
    else if (k === ' ' && index >= 0) {
      if (!e.repeat) pick(cursor, e.shiftKey, !e.shiftKey)
    } else if (listDelete(e.nativeEvent)) run('remove')
    else if ((k === 'contextmenu' || (k === 'f10' && e.shiftKey)) && index >= 0) {
      const rect =
        list.current?.querySelector('[data-index="' + index + '"]')?.getBoundingClientRect() ??
        list.current!.getBoundingClientRect()
      rowMenu(cursor, { x: rect.left + 40, y: rect.top + 22, origin: list.current! })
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
          if (e.shiftKey) {
            if (!anchor.current) anchor.current = cursor
            pick(keys[i], true)
          }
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
  const tabIcons = { plan: 'queuePlan', all: 'queueEntries', played: 'queuePlayed' } as const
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
    : s.tools?.sleepId
      ? timerLabel(s.tools, en, Date.now(), true) + (s.tools.quitAfter ? cn(' · 退出轻音', ' · Quit') : '')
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
  const time = !stats && (!selected.length || selected.length >= 4096) ? '…' :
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
            data-tip={cn('切换播放模式', 'Playback mode')}
          >
            <Icon name={modeGlyph} />
            <span>{(en ? english : modes)[mode - 100]}</span>
            <ChevronDown />
          </button>
        )}
        <button
          className="btn qb-manage"
          data-tip={editMenu}
          aria-label={editMenu}
          aria-haspopup="menu"
          onClick={(e) => show(e, 'edit')}
        >
          <Icon name="manageQueue" />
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
              <Icon name={s.error ? 'queueFailed' : s.playing ? 'queueFlow' : 'queuePaused'} size={14} cls="qb-wave" />{' '}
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
              <Icon name="retryPlay" />
              {cn('重试', 'Retry')}
            </button>
          ) : (
            <button
              className="qb-skip"
              data-tip={cn('下一首', 'Next') + (next ? ' · ' + next.title : '')}
              aria-label={cn('下一首', 'Next track')}
              onClick={() => send({ type: 'next' })}
            >
              <Icon name="next" />
              <span>{cn('下一首', 'Next')}</span>
            </button>
          )}
          <button
            className="btn"
            {...iconHint(cn('定位当前曲目', 'Locate current track'))}
            onClick={locateCurrent}
          >
            <Icon name="locatePlaying" />
          </button>
        </div>
      )}
      <ActionSwitch selected={naming} className="queue-top">
        {naming ? (
          <form
            className="qb-name row"
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim()) {
                edit('save', [], { name: name.trim() })
                closeNaming()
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
              onClick={closeNaming}
              aria-label={cn('取消', 'Cancel')}
            >
              <Icon name="cancelEdit" />
            </button>
          </form>
        ) : (
          <div className="row queue-bar">
            <PageTabs
              className="qb-tabs"
              en={en}
              label={cn('队列视图', 'Queue views')}
              items={tabs.map(([id, label]) => ({ id, label, icon: tabIcons[id] }))}
              current={tab}
              onChange={(id) => {
                setTab(id)
                list.current?.scrollTo(0, 0)
              }}
            />
            <div className="filter">
              <Icon name="queueSearch" />
              <input
                ref={search}
                value={draft ?? query}
                onCompositionStart={() => compose(query)}
                onCompositionEnd={(e) => {
                  compose(undefined)
                  input(e.currentTarget.value)
                }}
                onChange={(e) => {
                  if (draft !== undefined || (e.nativeEvent as InputEvent).isComposing) compose(e.currentTarget.value)
                  else input(e.currentTarget.value)
                }}
                placeholder={cn('查找队列', 'Find in queue')}
                aria-label={cn('查找队列', 'Find in queue')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    go(e.shiftKey ? -1 : 1)
                  }
                }}
              />
              <div className="qb-find-actions" data-active={isSearching} inert={!isSearching}>
                {isSearching && matches.length === 0 && tab !== 'all' ? (
                  <button className="qb-note" {...iconHint(cn('在全部队列中查找', 'Find in all tracks'))}
                    onClick={() => { setTab('all'); focusSearch() }}>
                    <Icon name="queueSearch" size={15} />
                    {cn('查找全部', 'Find in all')}
                  </button>
                ) : isSearching && (
                  <>
                    <small aria-live="polite">
                      {matches.length ? Math.max(1, hit + 1) + '/' + matches.length : cn('无匹配', 'No match')}
                    </small>
                    {matches.length > 1 && (
                      <button {...iconHint(cn('下一个匹配项', 'Next match'))} onClick={() => go(1)}>
                        <Icon name="nextMatch" size={15} />
                      </button>
                    )}
                  </>
                )}
              </div>
              <FieldClear visible={!!query} label={cn('清除查找', 'Clear search')} onClear={() => input('')} />
            </div>
            <button
              className="btn qb-matches"
              {...iconHint(cn('仅看匹配', 'Matches only'))}
              disabled={!isSearching}
              aria-pressed={isSearching && filter}
              onClick={() => only(!filter)}
            >
              <Filter />
            </button>
          </div>
        )}
      </ActionSwitch>
      <Reveal>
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
      </Reveal>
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
                <Icon name="showQueue" size={15} />
                {cn('查看全部', 'Show all')}
              </button>
            )}
            {!full && !all.length && (
              <button className="pill" onClick={() => open('')}>
                <Icon name="returnLibrary" size={15} />
                {cn('返回选歌', 'Browse music')}
              </button>
            )}
          </div>
        ) : (
          <div style={{ height: v.getTotalSize(), position: 'relative' }}>
            {renderRows.map(({ index: i, start }, slot) => {
              const heading = groupAt.get(i)
              const key = keys[i],
                row = byKey.get(key, all.length - keys.length + i),
                track = row?.track
              if (!track) return null
              const on = key === current,
                p = allPicked || picked.has(key),
                pin = pins.has(key)
              const status =
                (s.error && on) || track.missing || bad.has(key)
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
                  key={v.reuse ? 'scroll-' + slot : key}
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
                    if (!isRowContent(e)) return
                    pick(key, e.shiftKey, e.ctrlKey || e.metaKey)
                    list.current?.focus({ preventScroll: true })
                  }}
                  onDoubleClick={(e) => {
                    if (isRowContent(e)) send({ type: 'select', id: key })
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    rowMenu(key, { x: e.clientX, y: e.clientY, origin: e.currentTarget })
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
                    className={'track track-line item' + (on ? ' current' : '')}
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
                      more={(button) => rowMenu(key, button)}
                      closeMore={menu?.key === key && !menu.batch && menu.anchor instanceof HTMLElement ? () => popup(undefined) : undefined}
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
                            {...iconHint(pin ? cn('取消优先', 'Release priority') : cn('下一首播放', 'Play next'))}
                            onClick={() => edit(pin ? 'release' : 'next', [key])}
                          >
                            {pin ? <Icon name="releasePriority" /> : <Icon name="queueMoveNext" />}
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
            <span className="grow" data-tip={time}>
              {cn('已选 ', 'Selected ') + selected.length}
              {other > 0 ? ' · ' + other + cn(' 项未显示', ' hidden') : ''}
              <span className="qb-clock"> · {time}</span>
            </span>
            <button
              className="btn"
              disabled={!selected.length}
              {...iconHint(cn('批量操作', 'Selection actions'))}
              onClick={(e) => {
                if (menu?.anchor === e.currentTarget) popup(undefined)
                else rowMenu(selected[0], e.currentTarget, true)
              }}
            >
              <Icon name="selectionMenu" />
            </button>
            <button className="pill" onClick={clear} data-tip={cn('取消选择', 'Deselect')}>
              <Icon name="clearSelection" />
              {cn('取消选择', 'Deselect')}
            </button>
            <button className="pill" disabled={!selected.length} onClick={() => run('next')}>
              <Icon name="queueMoveNext" />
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
              <Icon name="undoOrder" />
            </Btn>
            <Btn
              title={cn('重做队列修改', 'Redo queue change')}
              disabled={!view?.canRedo}
              click={() => edit('redo')}
            >
              <Icon name="redoOrder" />
            </Btn>
          </>
        )}
      </ActionSwitch>
      {menu && (
        <PopupMenu anchor={menu.anchor} label={editMenu} close={() => popup(undefined)} cls="qb-menu">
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
                    <Icon name="queueMoveNext" />
                    {cn('下一首播放', 'Play next')}
                  </button>
                  <button role="menuitem" onClick={() => run('pinLast', group)}>
                    <Icon name="requestEnd" />
                    {cn('加到点播末尾', 'End of requests')}
                  </button>
                  <button role="menuitem" onClick={() => run('tail', group)}>
                    <Icon name="queueMoveEnd" />
                    {cn('移至队尾', 'Move to end')}
                  </button>
                  {group.some((k) => pins.has(k) || tails.has(k)) && (
                    <button role="menuitem" onClick={() => run('release', group)}>
                      <Icon name="releasePriority" />
                      {cn('取消优先或延后', 'Release priority or delay')}
                    </button>
                  )}
                </>
              )}
              {group.length === 1 && group[0] === current && !video && (
                <>
                  <button role="menuitem" onClick={() => edit('done')}>
                    <Icon name={view?.retire ? 'keepAfter' : 'removeAfter'} />
                    {view?.retire
                      ? cn('取消播完移出', 'Keep after playing')
                      : cn('播完移出', 'Remove after playing')}
                  </button>
                  <button role="menuitem" onClick={() => edit('skip')}>
                    <Icon name="removeSkip" />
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
                  <TrackShortcuts track={menuTrack} onComments={comments} en={en} send={send} open={open} jobs={s.jobs} />
                </>
              )}
              {group.length > 1 && <SelectionDownloads ids={ids} s={s} en={en} send={send} />}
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
                  <Icon name="revealSelection" />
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
                    {k === 'versions' ? <Icon name="compareTracks" /> : k === 'issues' ? <Icon name="queueFaults" /> : <Icon name="queueSource" />}
                    {k === 'versions'
                      ? cn('预览疑似重复', 'Preview similar versions')
                      : k === 'issues'
                        ? cn('失效与缺失', 'Failed or missing') + ' · ' + (stats ? bad.size : '…')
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
              <DownloadAll en={en} send={send} name={cn('播放队列', 'Play queue')}
                enabled={queue.some(e => !!tracks[e.id]?.source)} getIds={() => queue.map(e => e.id)} />
              <button role="menuitem" disabled={!all.length} onClick={() => open('saveQueue')}>
                <Icon name="saveQueue" />
                {cn('队列另存为歌单', 'Save queue as playlist')}
              </button>
              <button
                role="menuitem"
                disabled={!all.length || (view?.saved?.length ?? 0) >= 5}
                onClick={() => namePanel(true)}
              >
                <Icon name="saveSnapshot" />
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
                {cn('队列去重', 'Deduplicate queue')} · {stats ? dup : '…'}
              </button>
              <button role="menuitem" disabled={all.length < 2} onClick={() => edit('reverse')}>
                <Icon name="reverse" />
                {cn('队列倒序', 'Reverse queue')}
              </button>
              <button role="menuitem" disabled={!upcoming.length} onClick={() => edit('keep')}>
                <Icon name="keepCurrent" />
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
