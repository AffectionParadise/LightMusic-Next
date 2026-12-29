import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { historyResults, type HistoryFilter } from '../../../../core/historyView'
import type { HistoryEvent as Row } from '../../../../shared/playHistory'
import type { State } from '../../../../shared/model'
import { canAttemptPlayback } from '../../../../shared/sources'
import { useHistory } from './useHistory'
import { useHistorySearch } from './useHistorySearch'

export function useHistoryResults(s: State, f: HistoryFilter, restoring: boolean) {
  const { data: snapshot, week, today, loading, error, retry, undo, progress, pageRevision, tailRevision } =
    useHistory(s, restoring)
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
  // 前曲结束与下曲启动可能各发布一次修订，索引和搜索都就绪前保留完整视图。删除、清空和切换筛选后禁止复用旧搜索结果。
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
    filtering && last?.data.ordinal === data.ordinal && last.tailRevision === tailRevision && last.filter.view === f.view
      ? last.rows
      : rows
  return {
    data, week, today, loading, error, retry, undo, progress, pending, refreshing, busy,
    retained: !!retained, fallback, filtering, waiting, rows, visibleRows, available
  }
}
