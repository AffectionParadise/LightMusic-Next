import { useEffect, useMemo, type RefObject } from 'react'
import { canReportRow, scopeOf, type ReportSelection } from '../../../../core/historyView'
import type { Query } from '../../../../core/listeningRange'
import { historyBatchLimit, type HistoryEvent as Row } from '../../../../shared/playHistory'
import type { HistoryMemory, useHistoryMemory } from './useHistoryMemory'
import type { useHistoryActions } from './useHistoryActions'
import type { useHistoryResults } from './useHistoryResults'

type ReportOptions = {
  en: boolean
  memory: HistoryMemory
  current?: Row
  search: RefObject<HTMLInputElement | null>
  state: Pick<ReturnType<typeof useHistoryMemory>, 'f' | 'picked' | 'gather' | 'expanded' | 'detail'>
  results: Pick<ReturnType<typeof useHistoryResults>, 'busy' | 'data' | 'today' | 'waiting'>
  actions: Pick<ReturnType<typeof useHistoryActions>, 'selected' | 'chosen' | 'overLimit'>
  report: (range: Query, selection?: ReportSelection) => void
  returnReport: () => void
}

// 报告入口共用当前筛选范围，返回时恢复触发位置，避免定位到已收起的概览。
export function useHistoryReport({
  en, memory, current, search, state, results, actions, report, returnReport
}: ReportOptions) {
  const { f, picked, gather, expanded, detail } = state
  const { busy, data, today, waiting } = results
  const { selected, chosen, overLimit } = actions
  const t = (zh: string, eng: string) => (en ? eng : zh)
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
    () => !scoped || chosen.some(canReportRow),
    [chosen, scoped]
  )
  const disabled = busy || (scoped && (overLimit || !hasCredit))
  const limitHint = t('请缩小日期范围或选择部分记录', 'Narrow the date range or select fewer plays')
  const updatingHint = waiting ? t('正在筛选…', 'Filtering…') : t('正在更新播放历史', 'Updating history')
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
    // 虚拟列表首次渲染后才测量滚动元素。
    if (!origin.startsWith('group:')) return restore()
    const frame = requestAnimationFrame(restore)
    return () => cancelAnimationFrame(frame)
  }, [busy, memory, current])
  const openReport = () => {
    if (disabled) return
    if (mode === 'report' && memory.returnTo) return returnReport()
    const range: Query = mode === 'week' ? { kind: 'custom', day: today - 6, end: today } : f.range
    if (scoped) selectionReport(chosen, label, 'overview', range)
    else visit(range)
  }
  function openPeriod(period: number, hours: string) {
    if (busy || overLimit) return
    const scope = scopeOf(chosen, period, f.range)
    if (scope)
      visit(
        f.range,
        { scope, label: hours + t(' · 时段报告', ' · Period report') },
        'period:' + period
      )
  }
  return {
    focus, mode, caption, reportHint, reportIcon, disabled, openPeriod, openReport,
    selectionReport, limitHint, updatingHint
  } as const
}
