import { validQuery } from '../../../../core/listeningRange'
import { choice, recall, useRecord } from '../../ui/browseMemory'
import { BusyIcon } from '../../ui/BusyIcon'
import { useEffect, useState, useRef, useMemo, useCallback, useLayoutEffect } from 'react'
import { Search, History, CalendarClock, CirclePlay } from 'lucide-react'
import {
  defaultHistory,
  historyResults,
  scopeOf,
  type HistoryFilter,
  type ReportSelection
} from '../../../../core/historyView'
import type { ReportBookmark } from '../annual/AnnualReport'
import { HistoryOverview } from './HistoryOverview'
import { type Query } from '../../../../core/listeningRange'
import {
  historyBatchLimit,
  historyOn,
  privateMode,
  type HistoryEvent as Row
} from '../../../../shared/playHistory'
import { canAttemptPlayback } from '../../../../shared/sources'
import { active } from '../../../../shared/model'
import type { Shared } from '../../App'
import { Icon } from '../../ui/Controls'
import { FieldClear, FilterInput } from '../../ui/Inputs'
import { PageTabs } from '../../ui/PageTabs'
import { Reveal } from '../../ui/Disclosure'
import { batchExit } from '../../ui/modalMotion'
import { blockedShortcut } from '../../../../shared/keys'
import { listDelete, listPrimary } from '../../ui/listKeys'
import { Layer } from '../../ui/Popups'
import { useMotion } from '../../lib/useMotion'
import { useArtworkMotion } from '../../lib/entityMotion'
import { useHistory } from './useHistory'
import { useHistorySearch } from './useHistorySearch'
import { HistorySelection } from '../../../../core/historySelection'
import { HistoryFilters, labels, type FilterChange } from './HistoryFilters'
import { HistoryDetail } from './HistoryDetail'
import type { VisitCredit } from '../../../../shared/trackCredits'
import { HistoryList, rowKey } from './HistoryList'
import { HistoryMenu, PlaylistDialog } from './HistoryMenu'
import { AccountLink } from '../accounts/AccountNavigation'
import './history.css'

const viewIcons = { recent: History, timeline: CalendarClock, resume: CirclePlay }

function RefreshNotice({ en }: { en: boolean }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 300)
    return () => clearTimeout(timer)
  }, [])
  return visible ? (
    <div className="hist-loading hist-refresh" role="status">
      <BusyIcon inline={false} />
      {en ? 'Refreshing history…' : '正在更新历史…'}
    </div>
  ) : null
}

export type Menu = {
  anchor: HTMLElement | { x: number; y: number; origin?: HTMLElement }
  row?: Row
  group?: Row[]
  manage?: boolean
  fromCount?: boolean
  selection?: boolean
}
export type HistoryMemory = {
  filter: HistoryFilter
  top: number
  returnTo?: ReportBookmark
  revision?: number
  from?: HistoryMemory
  picked?: HistorySelection
  detail?: string
  gather?: boolean
  expanded?: boolean
  folded?: Set<string>
  focus?: string
  drawerTop?: number
}
type Props = Shared & {
  memory: HistoryMemory
  report: (range: Query, selection?: ReportSelection) => void
  returnReport: () => void
  library: (id: string) => void
  lookup: (term: string) => void
  details: VisitCredit
  playingPage: () => void
}

export function HistoryPage(props: Props) {
  const { s, en, send, set, memory, report, library, lookup, playingPage } = props
  const t = (zh: string, eng: string) => (en ? eng : zh),
    l = labels(en)
  const { data: snapshot, week, today, loading, error, retry, undo, progress, pageRevision, tailRevision } =
    useHistory(s, !!(memory.focus || memory.top || memory.picked))
  const [f, filter] = useState(() => {
    const saved = memory.filter
    if (memory.returnTo || saved.reportOnly || memory.picked || memory.focus || memory.top) return saved
    const view = choice<HistoryFilter['view']>('tab', 'history.view', ['recent','timeline','resume'], saved.view)
    const sort = choice<HistoryFilter['sort']>('sort', 'history.sort', ['latest','count','time','progress'], saved.sort)
    let range = saved.range
    try {
      const parsed = JSON.parse(recall('filter', 'history.range') ?? 'null')
      if (validQuery(parsed) && typeof parsed !== 'number') range = parsed
    } catch { /* Keep the default range. */ }
    return { ...saved, view, sort, range, search: recall('text', 'history.query') ?? saved.search,
      sessions: view === 'timeline' && recall('filter', 'history.sessions') === '1' }
  }),
    [reset, bump] = useState(0)
  const [picked, pick] = useState(() => memory.picked ?? HistorySelection.of()),
    [detail, setDetail] = useState(memory.detail)
  const [expanded, expand] = useState(!!memory.expanded),
    [gather, group] = useState(memory.gather ?? recall('filter', 'history.gather') !== '0')
  const ordinary = !memory.returnTo && !f.reportOnly
  useRecord('tab', 'history.view', f.view, ordinary)
  useRecord('filter', 'history.range', JSON.stringify(f.range), ordinary)
  useRecord('filter', 'history.sessions', f.sessions ? '1' : '', ordinary)
  useRecord('filter', 'history.gather', gather ? '1' : '0', ordinary)
  useRecord('sort', 'history.sort', f.sort, ordinary)
  useRecord('text', 'history.query', f.search, ordinary)
  useLayoutEffect(() => { memory.filter = f }, [memory, f])
  const inspect = (e?: Row) => {
    memory.drawerTop = 0
    setDetail(e?.key)
  }
  const [menu, displayMenu] = useState<Menu>(),
    [playlist, save] = useState<Row[]>()
  const search = useRef<HTMLInputElement>(null)
  const locate = useRef<((key: string) => void) | null>(null)
  const motion = useMotion(s.prefs)
  const covers = useArtworkMotion(motion.collections)
  const body = useRef<HTMLDivElement>(null)
  const hidden = privateMode(s),
    paused = !historyOn(s.prefs)
  const privacy = hidden
    ? t('退出隐私播放', 'Exit private playback')
    : t('本次启动隐私播放', 'Play privately for this session')
  const available = useCallback(
    (e: Row) => {
      const r = s.tracks[e.id]
      return !!r && !r.missing && !r.restricted && !r.unavailable && canAttemptPlayback(r)
    },
    [s.tracks]
  )
  const liked = useMemo(() => new Set(s.lists.find((x) => x.id === 'liked')?.ids), [s.lists])
  const { hits, pending, fallback: searchFallback } = useHistorySearch(
    snapshot,
    s.tracks,
    f.search,
    !loading && !progress && !error
  )
  const refreshing =
    !error &&
    !loading &&
    !progress &&
    s.historyRevision !== undefined &&
    s.historyRevision > (pageRevision ?? 0)
  const busy = loading || !!progress || pending || error || refreshing
  // Finishing the previous play and starting the next can each publish a new
  // revision. Keep a complete view until both its index and search are ready.
  // Never reuse search results across a deletion, clear or change of filters.
  const painted = useRef<
    { rows: Row[]; data: typeof snapshot; filter: HistoryFilter; tailRevision?: number; fallback: boolean } | undefined
  >(undefined)
  const last = painted.current
  const retained =
    (refreshing || pending) && last?.filter === f && last.tailRevision === tailRevision ? last : undefined
  const data = retained?.data ?? snapshot
  const fallback = retained?.fallback ?? searchFallback
  const filtering = pending && !retained
  const waiting = filtering || !!(progress && f.search.trim())
  const rows = useMemo(() => {
    if (waiting) return []
    if (retained) return retained.rows
    return historyResults(data, f, liked, available, s.prefs.historySkip, s.prefs.historyShowSkips, hits)
  }, [data, f, liked, available, s.prefs.historySkip, s.prefs.historyShowSkips, hits, waiting, retained])
  useLayoutEffect(() => {
    if (!busy) painted.current = { rows, filter: f, data, tailRevision, fallback }
    if (error) painted.current = undefined
  }, [rows, f, busy, error, data, tailRevision, fallback])
  const visibleRows =
    filtering && last?.data.ordinal === data.ordinal && last.filter.view === f.view ? last.rows : rows
  const playingId = active(s)?.id
  const playingRow = useMemo(
    () => (playingId ? rows.find((e) => e.id === playingId) : undefined),
    [rows, playingId]
  )
  const selected = useMemo(
    () => (picked.size ? rows.filter((e) => picked.has(rowKey(e, f.view))) : []),
    [rows, picked, f.view]
  )
  const chosen = selected.length ? selected : rows
  const playable = useMemo(() => chosen.some(available), [chosen, available])
  const overLimit = chosen.length > historyBatchLimit
  function playChosen() {
    const ready = chosen.filter(available)
    replay(ready, f.view === 'resume' ? ready[0]?.position : 0)
  }
  function show(value?: Menu) {
    if (!value) return displayMenu(undefined)
    if (busy) return
    // Freeze action targets while the popup is open, including on track change.
    const group =
      value.group ?? (value.row && !picked.has(rowKey(value.row, f.view)) ? [value.row] : chosen)
    if (group.length > historyBatchLimit && !value.manage) return
    displayMenu({ ...value, selection: !!selected.length, group: group.length > historyBatchLimit ? [] : group })
  }
  const current = useMemo(
    () =>
      detail
        ? (rows.find((e) => e.key === detail) ?? data.timeline.find((e) => e.key === detail))
        : undefined,
    [rows, data, detail]
  )
  function toggleDetail(row?: Row) {
    if (row?.key === current?.key) return
    const source = row
      ? '.hist-scroll [data-entity-key="' + CSS.escape('history:' + row.key) + '"]'
      : '.hist-detail .hist-art'
    covers.capture(body.current?.querySelector<HTMLElement>(source))
    inspect(row)
  }
  useLayoutEffect(() => {
    const root = body.current
    if (!root) return
    if (current) {
      covers.arrive(root.querySelector('.hist-detail'), { lift: true, right: root.getBoundingClientRect().right })
    } else covers.arrive(root.querySelector('.hist-scroll'), { lift: true })
  }, [covers, current?.key])
  const change: FilterChange = (patch, clear) => {
    const next = { ...(clear ? defaultHistory() : f), ...patch }
    if (!clear && ('range' in patch || 'view' in patch || 'reportOnly' in patch)) next.segment = undefined
    if (patch.credit === 'no') {
      next.reportOnly = false
      next.segment = undefined
    }
    if (!next.reportOnly) next.scope = undefined
    if ('expectedMs' in patch) memory.revision = s.historyRevision
    else if (!('sessions' in patch)) next.expectedMs = undefined
    if (next.view !== 'timeline') next.sessions = false
    filter(next)
    memory.filter = next
    if ('sessions' in patch) return
    memory.top = 0
    memory.folded = undefined
    bump((n) => n + 1)
    pick(HistorySelection.of())
    inspect(undefined)
  }
  const clear = () => change({ view: f.view }, true)
  const checkAll = () => {
    if (!busy)
      pick(
        selected.length === rows.length
          ? HistorySelection.of()
          : HistorySelection.of(rows.map((e) => rowKey(e, f.view)))
      )
  }
  const invert = () =>
    pick(HistorySelection.of(rows.map((e) => rowKey(e, f.view)).filter((key) => !picked.has(key))))
  function replay(items: Row[], position = 0, index = 0) {
    if (busy || !items.length || items.length > historyBatchLimit) return
    const item = items[index]
    if (
      item.end === 'active' &&
      position > 0 &&
      s.tools &&
      s.queue.find((x) => x.key === s.current)?.id === item.id
    ) {
      if (!s.playing) send({ type: 'toggle' })
    } else
      send({ type: 'play', ids: items.map((e) => e.id), index, position, origin: t('播放历史', 'History') })
    if (item.video) playingPage()
  }
  function play(row: Row) {
    if (!available(row)) return lookup(row.title + ' ' + row.artist)
    if (rows.length > historyBatchLimit) return replay([row], f.view === 'resume' ? row.position : 0)
    const items = rows.filter(available)
    replay(items, f.view === 'resume' ? row.position : 0, items.indexOf(row))
  }
  function remove() {
    if (busy || overLimit) return
    if (f.view === 'timeline') send({ type: 'history', action: 'delete', keys: selected.map((e) => e.key) })
    else
      send({
        type: 'history',
        action: f.view === 'resume' ? 'dismiss' : 'hide',
        keys: selected.map((e) => e.id)
      })
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        // Native modal dialogs make the page inert without setting the DOM attribute.
        blockedShortcut(e) ||
        !search.current?.getClientRects().length ||
        search.current.closest('[inert]') ||
        (e.repeat && (e.key === 'Escape' || e.key === 'Delete'))
      )
        return
      const primary = listPrimary(e)
      if (primary && e.key.toLowerCase() === 'f') {
        search.current.focus()
        search.current.select()
      } else if (e.key === 'Escape') {
        if (detail) toggleDetail()
        else if (selected.length) {
          if (document.activeElement?.closest('.hist-count, .hist-batch')) {
            body.current?.parentElement?.querySelector<HTMLButtonElement>('.hist-check')?.focus({ preventScroll: true })
          }
          pick(HistorySelection.of())
        }
        else if (expanded) {
          const toggle = body.current?.parentElement?.querySelector<HTMLButtonElement>('.hist-filter-button')
          toggle?.focus({ preventScroll: true })
          expand(false)
        }
        else if (f.search) change({ search: '' })
        else return
      } else if (
        (e.target as HTMLElement)?.closest('input:not([type=checkbox]),textarea,select,[contenteditable]')
      )
        return
      else if (primary && e.key.toLowerCase() === 'a') {
        if (!busy && selected.length !== rows.length) checkAll()
      } else if (primary && e.key.toLowerCase() === 'i') {
        if (!busy && !e.repeat) invert()
      } else if (primary && e.key.toLowerCase() === 'z' && undo) send({ type: 'history', action: 'undo' })
      // A playback refresh can unmount the focused row while preserving the selection.
      else if (listDelete(e) && selected.length &&
        (e.target === document.body || (e.target as Element)?.closest('.hist-page'))) remove()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    document.addEventListener('keydown', keys, true)
    return () => document.removeEventListener('keydown', keys, true)
  })
  const title = t('播放历史', 'History')
  const restricted = !!(
    f.search ||
    f.track ||
    f.artist ||
    f.discover ||
    f.scope ||
    f.segment ||
    f.source ||
    f.kind ||
    f.origin ||
    f.status ||
    f.access ||
    f.favorite ||
    f.period ||
    f.duration ||
    f.frequency ||
    f.listened ||
    f.coverage ||
    f.credit ||
    f.weekday ||
    f.quality
  )
  const focus = !!(restricted || f.reportOnly || f.range.kind !== 'all' || data[f.view].length)
  const mode = selected.length
    ? 'picked'
    : f.reportOnly && (!restricted || f.expectedMs !== undefined)
      ? 'report'
      : restricted
        ? 'results'
        : f.range.kind !== 'all'
          ? 'period'
          : 'week'
  const label =
    mode === 'picked'
      ? t('所选播放', 'Selected plays')
      : mode === 'results'
        ? t('筛选结果', 'Filtered plays')
        : t('听歌报告', 'Listening report')
  const scoped = mode === 'picked' || mode === 'results'
  const hasCredit = useMemo(
    () => !scoped || chosen.some((row) => Object.keys(row.slots).length > 0),
    [chosen, scoped]
  )
  const disabled = busy || (scoped && (overLimit || !hasCredit))
  const allChecked = rows.length > 0 && selected.length === rows.length
  const checkLabel = allChecked ? t('取消全选', 'Deselect') : t('全选', 'Select all')
  const playLabel = selected.length ? t('播放所选', 'Play selected') : t('播放全部', 'Play all')
  const limitHint = t('请缩小日期范围或选择部分记录', 'Narrow the date range or select fewer plays')
  const updatingHint = waiting ? t('正在筛选…', 'Filtering…') : t('正在更新播放历史', 'Updating history')
  const playHint = busy
    ? updatingHint
    : overLimit
      ? limitHint
      : !playable
        ? t('当前范围内没有可播放的曲目', 'No playable tracks in this selection')
        : playLabel
  const reportIcon = mode === 'picked' ? 'selectionReport'
    : mode === 'results' ? 'filteredReport'
      : mode === 'report' && memory.returnTo ? 'back' : 'historyReport'
  const caption =
    mode === 'picked'
      ? t('所选报告', 'Selection report')
      : mode === 'results'
        ? t('结果报告', 'Results report')
        : mode === 'report' && memory.returnTo
          ? t('返回报告', 'Back to report')
          : t('查看报告', 'Report')
  const reportHint = busy
    ? updatingHint
    : scoped && overLimit
      ? limitHint
      : !hasCredit
        ? t('这些记录没有计入报告的时长', 'No credited listening time in these plays')
        : caption
  function visit(range: Query, selection?: ReportSelection, focus = 'overview') {
    memory.picked = picked
    memory.gather = gather
    memory.expanded = expanded
    memory.detail = detail
    memory.focus = focus
    report(range, selection)
  }
  function selectionReport(items: Row[], name: string, from = 'overview', range: Query = f.range) {
    if (busy || items.length > historyBatchLimit) return
    const subset = scopeOf(items)
    if (subset) visit(range, { scope: subset, label: name }, from)
  }
  useEffect(() => {
    if (busy || !memory.focus) return
    const origin = memory.focus
    if (current) {
      memory.focus = undefined
      return
    }
    const restore = () => {
      const buttons = document.querySelectorAll<HTMLElement>(
        '.hist-header :is(.hist-report,.hist-report-alt):enabled'
      )
      const group = Array.from(document.querySelectorAll<HTMLElement>('.hist-group-report')).find(
        (el) => 'group:' + el.dataset.group === origin
      )
      const period = Array.from(
        document.querySelectorAll<HTMLElement>('.hist-periods button:enabled')
      ).find((el) => 'period:' + el.dataset.period === origin && !el.closest('[inert]') && el.getClientRects().length)
      const trigger = period ?? group ?? Array.from(buttons).find((el) => !el.closest('[inert]') && el.getClientRects().length)
      ;(trigger ?? search.current)?.focus({ preventScroll: true })
      memory.focus = undefined
    }
    // The virtualizer measures its scrolling element after the first render.
    if (!origin.startsWith('group:')) return restore()
    const frame = requestAnimationFrame(restore)
    return () => cancelAnimationFrame(frame)
  }, [busy, memory, current])
  useEffect(() => {
    memory.picked = undefined
    memory.detail = undefined
  }, [memory])
  const revive = () => {
    if (s.prefs.historyPrivate) set({ historyPrivate: false })
    if (s.privateSession) send({ type: 'history', action: 'privacy', enabled: false })
  }
  const line = hidden
    ? t(
        '隐私播放中，暂停记录历史、报告和续听进度。',
        'Private playback pauses history, reports and resume positions.'
      )
    : paused
      ? t('已暂停记录，已有历史与报告将保留。', 'Recording paused. History and reports are kept.')
      : !s.prefs.historyReports
        ? t('新播放不计入听歌报告。', 'New plays are excluded from reports.')
        : ''
  const removeName =
    f.view === 'timeline'
      ? t('删除所选播放明细', 'Delete selected plays')
      : f.view === 'resume'
        ? t('从继续收听隐藏', 'Hide from Continue')
        : t('从最近播放移除', 'Remove from recent')
  const openReport = () => {
    if (disabled) return
    if (mode === 'report' && memory.returnTo) return props.returnReport()
    const range: Query = mode === 'week' ? { kind: 'custom', day: today - 6, end: today } : f.range
    if (scoped) selectionReport(chosen, label, 'overview', range)
    else visit(range)
  }
  return (
    <div className="hist-page" lang={en ? 'en' : 'zh'} data-reduce={motion.lists || motion.overlays} data-view={f.view}>
      <div className="hist-header" data-expanded={expanded} data-refreshing={!!retained}>
        <div className="hist-head">
          {memory.returnTo && (
            <button
              className="hist-back"
              aria-label={t('回到原报告', 'Return to originating report')}
              data-tip={t('回到原报告', 'Return to originating report')}
              onClick={props.returnReport}
            >
              <Icon name="back" />
            </button>
          )}
          <h1>{title}</h1>
          <AccountLink section={2} en={en} />
          <button
            className="hist-report-alt"
            data-visible={!!line || expanded}
            onClick={openReport}
            disabled={disabled}
            aria-label={caption}
            data-tip={reportHint}
          >
            <Icon name={reportIcon} size={16} />
          </button>
          <label className="hist-search" data-searching={filtering}>
            <Search size={16} />
            <FilterInput
              type="search"
              aria-label={t('搜索历史', 'Search history')}
              placeholder={t('歌曲、歌手、专辑、来源…', 'Track, artist, album…')}
              ref={search}
              value={f.search}
              onValue={(text) => change({ search: text })}
            />
            <FieldClear
              visible={!!f.search}
              label={t('清空搜索', 'Clear search')}
              size={14}
              onClear={() => change({ search: '' })}
            />
          </label>
          <button
            aria-pressed={hidden}
            data-tip={privacy}
            aria-label={privacy}
            onClick={() =>
              hidden ? revive() : send({ type: 'history', action: 'privacy', enabled: true })
            }
          >
            <Icon name={hidden ? 'privateOn' : 'privateOff'} />
          </button>
          <button
            disabled={busy}
            aria-label={t('管理历史', 'Manage history')}
            data-tip={t('管理历史', 'Manage history')}
            onClick={(e) => show({ anchor: e.currentTarget, manage: true })}
          >
            <Icon name="manageHistory" size={19} />
          </button>
        </div>
        <div className="hist-overview" inert={expanded && !line}>
          {line ? (
            <div className="hist-notice" role="status">
              <span>{line}</span>
              <button
                onClick={() =>
                  hidden
                    ? revive()
                    : paused
                      ? set({ historyEnabled: true, historyLimit: s.prefs.historyLimit || 500 })
                      : set({ historyReports: true })
                }
              >
                <Icon name={hidden ? 'privateOn' : paused ? 'historyResume' : 'restoreReports'} size={15} />
                {hidden ? t('退出隐私', 'Exit') : paused ? t('恢复记录', 'Resume') : t('恢复报告', 'Enable reports')}
              </button>
            </div>
          ) : (
            <HistoryOverview
              en={en}
              today={today}
              data={data}
              week={week}
              comparable={!busy && memory.revision === s.historyRevision}
              actions={
                selected.length && (!busy || retained) ? (
                  <div
                    ref={batchExit}
                    className="hist-batch"
                    inert={busy}
                    role="group"
                    aria-label={t('批量操作', 'Batch actions')}
                  >
                    <button
                      onClick={invert}
                      aria-label={t('反选当前列表', 'Invert selection')}
                      data-tip={t('反选当前列表', 'Invert selection')}
                    >
                      <Icon name="invertSelection" size={16} />
                      <span>{t('反选', 'Invert')}</span>
                    </button>
                    <button
                      disabled={!playable || overLimit}
                      onClick={() => send({ type: 'append', ids: chosen.filter(available).map((e) => e.id) })}
                      aria-label={t('添加到队列', 'Add to queue')}
                      data-tip={t('添加到队列', 'Add to queue')}
                    >
                      <Icon name="append" size={16} />
                      <span>{t('加入队列', 'Queue')}</span>
                    </button>
                    <button
                      disabled={overLimit}
                      onClick={() => save(selected)}
                      aria-label={t('保存为歌单', 'Save as playlist')}
                      data-tip={t('保存为歌单', 'Save as playlist')}
                    >
                      <Icon name="saveSelection" size={16} />
                      <span>{t('存为歌单', 'Playlist')}</span>
                    </button>
                    <button
                      disabled={overLimit}
                      onClick={remove}
                      aria-label={removeName}
                      data-tip={removeName}
                    >
                      <Icon
                        name={
                          f.view === 'timeline'
                            ? 'historyDelete'
                            : f.view === 'resume'
                              ? 'hideResume'
                              : 'listRemove'
                        }
                        size={16}
                      />
                    </button>
                  </div>
                ) : null
              }
              rows={chosen}
              f={f}
              mode={mode}
              caption={caption}
              reportHint={reportHint}
              reportIcon={reportIcon}
              disabled={disabled}
              change={change}
              openPeriod={(period, hours) => {
                if (busy || overLimit) return
                const scope = scopeOf(chosen, period, f.range)
                if (scope)
                  visit(
                    f.range,
                    { scope, label: hours + t(' · 时段报告', ' · Period report') },
                    'period:' + period
                  )
              }}
              periodDisabled={busy || overLimit}
              searching={waiting}
              openReport={openReport}
            />
          )}
        </div>
        <div className="hist-navigation">
          <PageTabs
            className="hist-tabs"
            label={t('历史视图', 'History views')}
            en={en}
            current={f.view}
            items={(['recent', 'timeline', 'resume'] as const).map((id) => {
              const total = progress && id === 'timeline' ? progress.total : data[id].length
              const count =
                f.view === id && filtering
                  ? '…'
                  : f.view === id && rows.length !== total
                    ? rows.length + ' / ' + total
                    : total
              return { id, label: l[id], icon: viewIcons[id], count }
            })}
            onChange={(view) =>
              change({
                view,
                discover: undefined,
                reportOnly: view === 'timeline' ? f.reportOnly : false
              })
            }
          />
          <div className="hist-selection" role="group" aria-label={t('选择与播放', 'Selection and playback')}>
            <Reveal mode="inline" className="hist-selection-menu">
              {!!selected.length && (
                <button
                  disabled={busy || overLimit}
                  className="hist-count"
                  aria-haspopup="menu"
                  aria-expanded={!!menu?.fromCount}
                  aria-label={t('已选操作', 'Selection actions')}
                  aria-description={t('已选 ', 'Selected ') + selected.length}
                  data-tip={overLimit ? limitHint : t('已选操作', 'Selection actions') + ' · ' + selected.length}
                  onClick={(ev) => show(menu?.fromCount ? undefined : { anchor: ev.currentTarget, fromCount: true })}
                  onKeyDown={(ev) => {
                    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return
                    ev.preventDefault()
                    ev.stopPropagation()
                    show({ anchor: ev.currentTarget, fromCount: true })
                  }}
                >
                  {selected.length}
                  <Icon name="selectionMenu" size={15} />
                </button>
              )}
            </Reveal>
            <div className="hist-pick">
              <Reveal mode="inline">
                {playingRow && (
                  <button
                    disabled={busy}
                    className="hist-locate"
                    aria-label={t('定位当前曲目', 'Locate current track')}
                    data-tip={t('定位当前曲目', 'Locate current track')}
                    onClick={() => locate.current?.(playingRow.key)}
                  >
                    <Icon name="locatePlaying" size={17} />
                  </button>
                )}
              </Reveal>
              <button
                className="hist-check"
                aria-label={checkLabel}
                data-tip={checkLabel}
                disabled={busy || !rows.length}
                onClick={checkAll}
              >
                <Icon name={allChecked ? 'clearSelection' : 'selectAll'} size={16} />
                <span>{checkLabel}</span>
              </button>
            </div>
            <button
              className="pill primary hist-play"
              disabled={busy || !playable || overLimit}
              aria-label={playLabel}
              data-tip={playHint}
              onClick={playChosen}
            >
              <Icon name={selected.length ? 'playSelection' : 'playAll'} size={17} />
              <span>{playLabel}</span>
            </button>
          </div>
        </div>
        <HistoryFilters
          en={en}
          data={data}
          f={f}
          change={change}
          today={today}
          expanded={expanded}
          toggle={() => expand((open) => !open)}
          track={f.track && s.tracks[f.track]?.title}
          gather={gather}
          group={() => group(!gather)}
        />
      </div>
      {(refreshing || retained) && !fallback && !overLimit && <RefreshNotice en={en} />}
      {(progress || fallback || overLimit) && (
        <div className="hist-loading" role="status">
          {progress ? (
            <>
              <BusyIcon inline={false} />
              <span>{t('正在载入历史', 'Loading history')}</span>
              <progress
                aria-label={t('读取进度', 'Loading progress')}
                value={progress.done}
                max={progress.total}
              />
              <span>
                {progress.done.toLocaleString()} / {progress.total.toLocaleString()}
              </span>
            </>
          ) : overLimit ? (
            t(
              '单次操作最多 20 万条，请缩小日期范围或选择部分记录。',
              'Limit each action to 200,000 plays. Narrow the dates or select fewer plays.'
            )
          ) : (
            t('拼音搜索暂不可用，当前仅匹配文字。', 'Phonetic search unavailable. Matching text only.')
          )}
        </div>
      )}
      <div
        className="hist-body"
        ref={body}
        data-detail={!!current}
        aria-busy={busy && !error}
        data-filtering={filtering}
        inert={!!progress || refreshing || pending}
      >
        {error || loading || !visibleRows.length ? (
          <div className="hist-empty">
            {!error && (waiting || loading || progress) ? <BusyIcon inline={false} size={29} /> : <History size={29} />}
            <b>
              {error
                ? t('无法读取历史', 'History unavailable')
                : waiting
                  ? t('正在筛选历史…', 'Filtering history…')
                  : loading || progress
                    ? t('正在读取历史…', 'Loading history…')
                    : focus
                      ? t('没有符合条件的记录', 'No matching plays')
                      : f.view === 'resume'
                        ? t('还没有待续听的内容', 'Nothing to resume')
                        : t('从下一次播放开始', 'Your next play will appear here')}
            </b>
            {!busy && (
              <p>
                {f.reportOnly
                  ? t(
                      '早期报告只保存分时统计。已过期的明细也不会在此显示。',
                      'Older reports kept time totals only. Expired details are unavailable.'
                    )
                  : f.view === 'resume' && !focus
                    ? t(
                        '播放至少 3 秒后中断的内容会显示在这里。',
                        'Stop after at least 3 seconds to resume here.'
                      )
                    : focus
                      ? t('请尝试其他日期或关键词。', 'Try another date or keyword.')
                      : t(
                          '成功播放后，记录会按时间出现在这里。',
                          'Playback history starts when audio starts.'
                        )}
              </p>
            )}
            {(!busy || error) && (
              <button className="pill" onClick={error ? retry : focus ? clear : () => library('local')}>
                <Icon name={error ? 'refresh' : focus ? 'clearFilters' : 'local'} size={15} />
                {error
                  ? t('重试', 'Retry')
                  : focus
                    ? t('清除筛选', 'Reset filters')
                    : t('前往曲库', 'Open library')}
              </button>
            )}
          </div>
        ) : (
          <HistoryList
            details={props.details}
            locate={locate}
            reduced={motion.lists || motion.overlays}
            reportGroup={(items, name, key) => selectionReport(items, name, 'group:' + key)}
            s={s}
            en={en}
            rows={visibleRows}
            f={f}
            data={data}
            today={today}
            picked={picked}
            pick={pick}
            inspected={current?.key}
            inspect={toggleDetail}
            play={play}
            menu={show}
            menuAnchor={menu?.anchor}
            memory={memory}
            gather={gather}
            available={available}
            reset={reset}
          />
        )}
        <Reveal mode="overlay" className="hist-drawer">
          {current && (
            <HistoryDetail
              details={props.details}
              row={current}
              events={data.byTrack.get(current.id) || []}
              track={s.tracks[current.id]}
              en={en}
              today={today}
              skip={s.prefs.historySkip}
              close={() => toggleDetail()}
              memory={memory}
              report={() =>
                selectionReport(data.byTrack.get(current.id) ?? [], current.title, 'detail', {
                  kind: 'all'
                })
              }
              drill={() => change({ view: 'timeline', track: current.id }, true)}
              replay={(e, pos) => replay([e], pos)}
              choose={inspect}
              available={available(current)}
              lookup={lookup}
            />
          )}
        </Reveal>
      </div>
      {!!undo && (
        <div className="hist-undo" key={undo} role="status">
          {t('已更新历史', 'History updated')}
          <button onClick={() => send({ type: 'history', action: 'undo' })}>
            <Icon name="undoHistory" size={14} />
            {t('撤销', 'Undo')}
          </button>
          <i className="hist-countdown" aria-hidden />
        </div>
      )}
      {menu && (
        <HistoryMenu
          {...props}
          menu={menu}
          invert={invert}
          rows={menu.group ?? []}
          report={() => selectionReport(menu.group ?? [], t('所选播放', 'Selected plays'))}
          f={f}
          data={data}
          change={change}
          close={() => show(undefined)}
          replay={replay}
          inspect={toggleDetail}
          save={save}
          available={available}
        />
      )}
      <Layer portal>
        {playlist && (
          <PlaylistDialog
            rows={playlist}
            tracks={s.tracks}
            en={en}
            close={() => save(undefined)}
            save={(keys, title) => send({ type: 'history', action: 'playlist', keys, title })}
          />
        )}
      </Layer>
    </div>
  )
}
