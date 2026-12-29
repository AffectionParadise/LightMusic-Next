import { BusyIcon } from '../../ui/BusyIcon'
import { useEffect, useEffectEvent, useState, useRef, useMemo, useLayoutEffect } from 'react'
import {
  defaultHistory,
  type ReportSelection
} from '../../../../core/historyView'
import { type Query } from '../../../../core/listeningRange'
import {
  historyBatchLimit,
  type HistoryEvent as Row
} from '../../../../shared/playHistory'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { blockedShortcut } from '../../../../shared/keys'
import { listDelete, listPrimary } from '../../ui/listKeys'
import { Layer } from '../../ui/Popups'
import { useMotion } from '../../lib/useMotion'
import { useArtworkMotion } from '../../lib/entityMotion'
import { useHistoryResults } from './useHistoryResults'
import { HistorySelection } from '../../../../core/historySelection'
import type { FilterChange } from './HistoryFilters'
import { HistoryDetail } from './HistoryDetail'
import type { VisitCredit } from '../../../../shared/trackCredits'
import { HistoryList } from './HistoryList'
import { rowKey, useHistoryActions, type Menu } from './useHistoryActions'
import { HistoryMenu, PlaylistDialog } from './HistoryMenu'
import { HistoryHeader } from './HistoryHeader'
import { useHistoryReport } from './useHistoryReport'
import './history.css'
import { type HistoryMemory, useHistoryMemory } from './useHistoryMemory'
import { RefreshNotice, HistoryEmpty } from './HistoryStatus'
export { type HistoryMemory } from './useHistoryMemory'

export type { Menu }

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
  const { s, en, send, set, memory, report, returnReport, library, lookup, playingPage } = props
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const state = useHistoryMemory(memory)
  const { f, filter, reset, bump, picked, pick, detail, setDetail, expanded, expand, gather } = state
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
  const results = useHistoryResults(s, f, !!(memory.focus || memory.top || memory.picked))
  const {
    data, today, loading, error, retry, undo, progress, pending, refreshing, busy,
    retained, fallback, filtering, waiting, rows, visibleRows, available
  } = results
  const actions = useHistoryActions({ s, en, send, f, rows, busy, picked, pick, available, lookup, playingPage })
  const { selected, chosen, overLimit, checkAll, invert, replay, play, remove } = actions
  function show(value?: Menu) {
    if (!value) return displayMenu(undefined)
    if (busy) return
    // 菜单打开期间固定操作目标，切歌时也不改变。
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
  const keys = useEffectEvent((e: KeyboardEvent) => {
    if (
      // 原生模态框会让页面不可交互，但不会设置对应文档属性。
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
    // 播放刷新可能卸载焦点行并保留选中状态。
    else if (listDelete(e) && selected.length &&
      (e.target === document.body || (e.target as Element)?.closest('.hist-page'))) remove()
    else return
    e.preventDefault()
    e.stopPropagation()
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys(event)
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [])
  const reports = useHistoryReport({ en, memory, current, search, state, results, actions, report, returnReport })
  const { focus, selectionReport } = reports
  useEffect(() => {
    memory.picked = undefined
    memory.detail = undefined
  }, [memory])
  return (
    <div className="hist-page" lang={en ? 'en' : 'zh'} data-reduce={motion.lists || motion.overlays} data-view={f.view}>
      <HistoryHeader
        s={s} en={en} send={send} set={set} memory={memory}
        state={state} results={results} actions={actions} reports={reports}
        search={search} locate={locate} returnReport={returnReport}
        menu={menu} show={show} save={save} change={change}
      />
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
          <HistoryEmpty en={en} error={error} waiting={waiting} loading={loading || !!progress} focus={focus}
            f={f} busy={busy} retry={retry} clear={clear} library={library} />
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
