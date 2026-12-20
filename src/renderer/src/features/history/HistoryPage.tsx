import { useLayoutEffect, useEffect, useState, useRef, useMemo, useCallback } from 'react'
import { Ellipsis, Search, History, Play, X, RotateCcw } from 'lucide-react'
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
import { historyOn, privateMode, type HistoryEvent as Row } from '../../../../shared/playHistory'
import { canAttemptPlayback } from '../../../../shared/sources'
import { active } from '../../../../shared/model'
import type { Shared } from '../../App'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { Layer } from '../../ui/Popups'
import { useMotion } from '../../lib/useMotion'
import { useHistory, useMatches } from './useHistory'
import { HistoryFilters, labels, type FilterChange } from './HistoryFilters'
import { HistoryDetail } from './HistoryDetail'
import { HistoryList, rowKey } from './HistoryList'
import { HistoryMenu, PlaylistDialog } from './HistoryMenu'
import './history.css'

export type Menu = {
  anchor: HTMLElement | { x: number; y: number }
  row?: Row
  group?: Row[]
  manage?: boolean
}
export type HistoryMemory = {
  filter: HistoryFilter
  top: number
  returnTo?: ReportBookmark
  revision?: number
  from?: HistoryMemory
  picked?: Set<string>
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
  details: (kind: 'artist' | 'album', row: Row) => void
  playingPage: () => void
}

export function HistoryPage(props: Props) {
  const { s, en, send, set, memory, report, library, lookup, playingPage } = props
  const t = (zh: string, eng: string) => (en ? eng : zh),
    l = labels(en)
  const { data, week, today, loading, error, retry, undo } = useHistory(s)
  const [f, filter] = useState(memory.filter),
    [reset, bump] = useState(0)
  const [picked, pick] = useState(() => memory.picked ?? new Set<string>()),
    [detail, setDetail] = useState(memory.detail)
  const [expanded, expand] = useState(!!memory.expanded),
    [gather, group] = useState(memory.gather ?? true)
  const inspect = (e?: Row) => {
    memory.drawerTop = 0
    setDetail(e?.key)
  }
  const [menu, displayMenu] = useState<Menu>(),
    [playlist, save] = useState<Row[]>()
  const search = useRef<HTMLInputElement>(null)
  const locate = useRef<((key: string) => void) | null>(null)
  const motion = useMotion(s.prefs)
  const tabs = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const bar = tabs.current
    const active = bar?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (!bar || !active) return
    const move = () => {
      bar.style.setProperty('--tab-left', active.offsetLeft + 'px')
      bar.style.setProperty('--tab-width', active.offsetWidth + 'px')
    }
    const sizes = new ResizeObserver(move)
    sizes.observe(bar)
    for (const button of bar.children) sizes.observe(button)
    move()
    return () => sizes.disconnect()
  }, [f.view])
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
  const hits = useMatches(s, data, f.search)
  const rows = useMemo(
    () => historyResults(data, f, liked, available, s.prefs.historySkip, s.prefs.historyShowSkips, hits),
    [data, f, liked, available, s.prefs.historySkip, s.prefs.historyShowSkips, hits]
  )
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
  const ready = useMemo(() => chosen.filter(available), [chosen, available])
  function show(value?: Menu) {
    if (!value) return displayMenu(undefined)
    // Freeze action targets while the popup is open, including on track change.
    const group =
      value.group ?? (value.row && !picked.has(rowKey(value.row, f.view)) ? [value.row] : chosen)
    displayMenu({ ...value, group })
  }
  const current = useMemo(
    () =>
      detail
        ? (rows.find((e) => e.key === detail) ?? data.timeline.find((e) => e.key === detail))
        : undefined,
    [rows, data, detail]
  )
  const change: FilterChange = (patch, clear) => {
    const next = { ...(clear ? defaultHistory() : f), ...patch }
    if (!clear && ('range' in patch || 'view' in patch || 'reportOnly' in patch)) next.segment = undefined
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
    pick(new Set())
    inspect(undefined)
  }
  const clear = () => change({ view: f.view }, true)
  const checkAll = () =>
    pick(selected.length === rows.length ? new Set() : new Set(rows.map((e) => rowKey(e, f.view))))
  function replay(items: Row[], position = 0, index = 0) {
    if (!items.length) return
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
    const items = rows.filter(available)
    replay(items, f.view === 'resume' ? row.position : 0, items.indexOf(row))
  }
  function remove() {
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
        e.defaultPrevented ||
        e.isComposing ||
        !search.current?.getClientRects().length ||
        search.current.closest('[inert]') ||
        document.querySelector('.popup-menu,.backdrop')
      )
        return
      const primary = (e.ctrlKey || e.metaKey) && !e.altKey
      if (primary && e.key.toLowerCase() === 'f') {
        search.current.focus()
        search.current.select()
      } else if (e.key === 'Escape') {
        if (detail) inspect(undefined)
        else if (selected.length) pick(new Set())
        else if (expanded) expand(false)
        else if (f.search) change({ search: '' })
        else return
      } else if (
        (e.target as HTMLElement)?.closest('input:not([type=checkbox]),textarea,select,[contenteditable]')
      )
        return
      else if (primary && e.key.toLowerCase() === 'a') checkAll()
      else if (primary && e.key.toLowerCase() === 'z' && undo) send({ type: 'history', action: 'undo' })
      else if (e.key === 'Delete' && selected.length) remove()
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
  const scope = useMemo(
    () => (mode === 'picked' || mode === 'results' ? scopeOf(chosen) : undefined),
    [chosen, mode]
  )
  const disabled = (mode === 'picked' || mode === 'results') && !scope
  const caption =
    mode === 'picked'
      ? t('所选报告', 'Selection report')
      : mode === 'results'
        ? t('结果报告', 'Results report')
        : mode === 'report' && memory.returnTo
          ? t('返回报告', 'Back to report')
          : t('查看报告', 'Report')
  function visit(range: Query, selection?: ReportSelection, focus = 'overview') {
    memory.picked = picked
    memory.gather = gather
    memory.expanded = expanded
    memory.detail = detail
    memory.focus = focus
    report(range, selection)
  }
  function selectionReport(items: Row[], name: string, from = 'overview', range: Query = f.range) {
    const subset = scopeOf(items)
    if (subset) visit(range, { scope: subset, label: name }, from)
  }
  useEffect(() => {
    if (loading || !memory.focus) return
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
      const trigger = group ?? Array.from(buttons).find((el) => el.getClientRects().length)
      ;(trigger ?? search.current)?.focus({ preventScroll: true })
      memory.focus = undefined
    }
    // The virtualizer measures its scrolling element after the first render.
    if (!origin.startsWith('group:')) return restore()
    const frame = requestAnimationFrame(restore)
    return () => cancelAnimationFrame(frame)
  }, [loading, memory, current])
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
  const openReport = () => {
    if (disabled) return
    if (mode === 'report' && memory.returnTo) return props.returnReport()
    const range: Query = mode === 'week' ? { kind: 'custom', day: today - 6, end: today } : f.range
    visit(range, scope ? { scope, label } : undefined)
  }
  return (
    <div className="hist-page" data-reduce={motion.lists || motion.overlays} data-view={f.view}>
      <div className="hist-header" data-expanded={expanded}>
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
          <button
            className="hist-report-alt"
            data-visible={!!line || expanded}
            onClick={openReport}
            disabled={disabled}
            aria-label={caption}
            data-tip={caption}
          >
            <Icon name="historyReport" size={16} />
          </button>
          <label className="hist-search">
            <Search size={16} />
            <input
              type="search"
              aria-label={t('搜索历史', 'Search history')}
              placeholder={t('歌曲、歌手、专辑、来源…', 'Track, artist, album…')}
              ref={search}
              value={f.search}
              onChange={(e) => change({ search: e.target.value })}
            />
            {!!f.search && (
              <button aria-label={t('清空搜索', 'Clear search')} onClick={() => change({ search: '' })}>
                <X size={14} />
              </button>
            )}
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
            aria-label={t('管理历史', 'Manage history')}
            data-tip={t('管理历史', 'Manage history')}
            onClick={(e) => show({ anchor: e.currentTarget, manage: true })}
          >
            <Ellipsis size={19} />
          </button>
        </div>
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
              <Icon name={hidden ? 'privateOff' : 'historyResume'} size={15} />
              {hidden ? t('退出隐私', 'Exit') : t('恢复记录', 'Resume')}
            </button>
          </div>
        ) : (
          <HistoryOverview
            en={en}
            today={today}
            data={data}
            week={week}
            comparable={!loading && !error && memory.revision === s.historyRevision}
            rows={chosen}
            f={f}
            mode={mode}
            caption={caption}
            disabled={disabled}
            change={change}
            openReport={openReport}
          />
        )}
        <div className="hist-navigation">
          <div ref={tabs} className="hist-tabs" role="group" aria-label={t('历史视图', 'History views')}>
            {(['recent', 'timeline', 'resume'] as const).map((view) => (
              <button
                key={view}
                aria-pressed={f.view === view}
                onClick={() =>
                  change({
                    view,
                    discover: undefined,
                    reportOnly: view === 'timeline' ? f.reportOnly : false
                  })
                }
              >
                {l[view]}
                <small>
                  {f.view === view && rows.length !== data[view].length ? rows.length + ' / ' : ''}
                  {data[view].length}
                </small>
              </button>
            ))}
          </div>
          <div className="hist-selection">
            {playingRow && (
              <button
                className="hist-locate"
                aria-label={t('定位当前曲目', 'Locate current track')}
                data-tip={t('定位当前曲目', 'Locate current track')}
                onClick={() => locate.current?.(playingRow.key)}
              >
                <Icon name="locatePlaying" size={16} />
              </button>
            )}
            {!!rows.length && (
              <button onClick={checkAll}>
                <Icon name={selected.length === rows.length ? 'clearSelection' : 'selectAll'} size={15} />
                {selected.length === rows.length ? t('取消全选', 'Deselect') : t('全选', 'Select all')}
              </button>
            )}
            {!!selected.length && (
              <button
                aria-label={t('已选操作', 'Selection actions')}
                onClick={(ev) => show({ anchor: ev.currentTarget })}
              >
                {selected.length}
                <Ellipsis size={14} />
              </button>
            )}
            <button
              className="hist-play"
              disabled={!ready.length}
              onClick={() => replay(ready, f.view === 'resume' ? ready[0]?.position : 0)}
            >
              <Play size={13} />
              {selected.length ? t('播放所选', 'Play selected') : t('播放全部', 'Play all')}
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
          toggle={() => expand(!expanded)}
          track={f.track && s.tracks[f.track]?.title}
          gather={gather}
          group={() => group(!gather)}
        />
      </div>
      <div className="hist-body" data-detail={!!current}>
        {error || loading || !rows.length ? (
          <div className="hist-empty">
            <History size={29} />
            <b>
              {error
                ? t('无法读取历史', 'History unavailable')
                : loading
                  ? t('正在读取历史…', 'Loading history…')
                  : focus
                    ? t('没有符合条件的记录', 'No matching plays')
                    : f.view === 'resume'
                      ? t('还没有待续听的内容', 'Nothing to resume')
                      : t('从下一次播放开始', 'Your next play will appear here')}
            </b>
            {!error && !loading && (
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
            {!loading && (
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
            locate={locate}
            reduced={motion.lists || motion.overlays}
            reportGroup={(items, name, key) => selectionReport(items, name, 'group:' + key)}
            s={s}
            en={en}
            rows={rows}
            f={f}
            data={data}
            today={today}
            picked={picked}
            pick={pick}
            inspected={current?.key}
            inspect={inspect}
            play={play}
            menu={show}
            memory={memory}
            gather={gather}
            available={available}
            reset={reset}
          />
        )}
        <Reveal mode="overlay" className="hist-drawer">
          {current && (
            <HistoryDetail
              row={current}
              events={data.byTrack.get(current.id) || []}
              track={s.tracks[current.id]}
              en={en}
              today={today}
              skip={s.prefs.historySkip}
              close={() => inspect(undefined)}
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
            <RotateCcw size={14} />
            {t('撤销', 'Undo')}
          </button>
          <i />
        </div>
      )}
      {menu && (
        <HistoryMenu
          {...props}
          menu={menu}
          invert={() => pick(new Set(rows.map((e) => rowKey(e, f.view)).filter((key) => !picked.has(key))))}
          rows={menu.group ?? []}
          report={() => selectionReport(menu.group ?? [], t('所选播放', 'Selected plays'))}
          f={f}
          data={data}
          change={change}
          close={() => show(undefined)}
          replay={replay}
          inspect={inspect}
          save={save}
          available={available}
        />
      )}
      <Layer portal>
        {playlist && (
          <PlaylistDialog
            rows={playlist}
            en={en}
            close={() => save(undefined)}
            save={(keys, title) => send({ type: 'history', action: 'playlist', keys, title })}
          />
        )}
      </Layer>
    </div>
  )
}
