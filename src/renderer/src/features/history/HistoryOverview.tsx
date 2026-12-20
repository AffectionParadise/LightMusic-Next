import { BusyIcon } from '../../ui/BusyIcon'
import { useMemo } from 'react'
import { dayDate, isoDay } from '../../../../core/listeningRange'
import {
  historySummary,
  type HistoryFilter,
  type HistoryIndex,
  type HistoryRow
} from '../../../../core/historyView'
import { spanLabel } from '../annual/reportLabels'
import { bounds } from '../../../../core/listeningRange'
import { Icon, type IconName } from '../../ui/Controls'
import { amount } from './HistoryDetail'
import { labels, type FilterChange } from './HistoryFilters'

export function HistoryOverview({
  en,
  today,
  data,
  week,
  comparable,
  actions,
  f,
  rows,
  mode,
  openReport,
  openPeriod,
  periodDisabled,
  searching,
  disabled,
  caption,
  reportIcon,
  change
}: {
  en: boolean
  comparable: boolean
  actions?: React.ReactNode
  today: number
  data: HistoryIndex
  week?: { days: number[]; ms: number; count: number }
  f: HistoryFilter
  rows: HistoryRow[]
  mode: 'week' | 'period' | 'results' | 'picked' | 'report'
  openReport: () => void
  openPeriod: (index: number, label: string) => void
  periodDisabled: boolean
  searching: boolean
  disabled: boolean
  caption: string
  reportIcon: IconName
  change: FilterChange
}) {
  const t = (a: string, b: string) => (en ? b : a)
  const l = labels(en)
  const days = week?.days ?? data.days
  const peak = Math.max(...days, 1)
  const stats = useMemo(() => historySummary(mode === 'week' ? [] : rows, f.range), [rows, mode, f.range])
  const maximum = Math.max(1, ...stats.periods)
  const seven = mode === 'week'
  const drill = mode === 'report'
  const time = seven ? (week?.ms ?? days.reduce((a, b) => a + b, 0)) : drill ? stats.credited : stats.ms
  const count = seven ? (week?.count ?? data.distinct) : stats.tracks
  const plays = seven ? data.plays : rows.length
  const title = seven
    ? t('近七日收听', 'Last 7 days')
    : drill
      ? t('报告中的播放', 'Plays in report')
      : mode === 'picked'
        ? t('已选记录', 'Selected plays')
        : mode === 'results'
          ? t('筛选结果', 'Filtered plays')
          : spanLabel(bounds(f.range))
  const missing =
    drill && comparable && f.expectedMs !== undefined ? Math.max(0, f.expectedMs - stats.credited) : 0
  const info = drill
    ? missing
      ? t('原报告中另有 ', 'Another ') + amount(missing, en) + t(' 仅有汇总统计', ' in totals only')
      : t('按相应时段的实际计入时长显示', 'Time credited in this range')
    : !seven && stats.credited !== stats.ms
      ? t('计入报告 ', 'Credited ') + amount(stats.credited, en)
      : ''
  const weekdays = en ? ['S', 'M', 'T', 'W', 'T', 'F', 'S'] : Array.from('日一二三四五六')
  return (
    <div className="hist-summary" data-mode={mode}>
      <div className="hist-reading" key={mode}>
        <small>{title}</small>
        <div>
          <strong>{searching && <BusyIcon />}{searching ? t('正在筛选…', 'Filtering…') : amount(time, en)}</strong>
          <span hidden={searching}>
            {count + t(' 首', count === 1 ? ' track' : ' tracks')} <i />{' '}
            {plays + t(' 条', plays === 1 ? ' play' : ' plays')}
          </span>
        </div>
        {!searching && info && <small className="hist-coverage">{info}</small>}
      </div>
      {actions ??
        (seven ? (
          <div
            className="hist-week-plot"
            role="group"
            aria-label={t('近七日每日明细', 'Daily plays over the last week')}
          >
            {days.map((ms, i) => {
              const day = today - 6 + i
              const label = isoDay(day) + ' · ' + amount(ms, en)
              return (
                <button
                  key={day}
                  aria-label={label}
                  data-tip={label}
                  onClick={() =>
                    change(
                      { view: 'timeline', range: { kind: 'day', day }, reportOnly: true, expectedMs: ms },
                      true
                    )
                  }
                >
                  <span>
                    <i style={{ height: Math.max(6, (100 * ms) / peak) + '%' }} data-empty={!ms} />
                  </span>
                  <small>{i === 6 ? t('今', 'Today') : weekdays[dayDate(day).getUTCDay()]}</small>
                </button>
              )
            })}
          </div>
        ) : stats.credited ? (
          <div
            className="hist-periods"
            role="group"
            aria-label={t('按时段查看报告', 'Report by listening period')}
          >
            {stats.periods.map((ms, i) => {
              const hours = ['00–06', '06–12', '12–18', '18–24'][i]
              const label = hours + ' · ' + amount(ms, en) + ' · ' + t('时段报告', 'Period report')
              return (
                <button
                  key={hours}
                  disabled={periodDisabled || !ms}
                  data-period={i}
                  aria-label={label}
                  data-tip={label}
                  onClick={() => openPeriod(i, hours)}
                >
                  <small>{hours}</small>
                  <span>
                    <i style={{ width: (100 * ms) / maximum + '%' }} />
                  </span>
                  <b>{ms ? amount(ms, en) : '—'}</b>
                </button>
              )
            })}
          </div>
        ) : null)}

      {seven && (
        <div className="hist-discover">
          {(['year', 'again', 'session'] as const).map(
            (key) =>
              (key === 'again' ? data.again.size : data[key].length) > 0 && (
                <button
                  key={key}
                  onClick={() =>
                    change({ discover: key, view: key === 'again' ? 'recent' : 'timeline' }, true)
                  }
                >
                  <Icon
                    name={key === 'again' ? 'rediscover' : key === 'year' ? 'onThisDay' : 'historySessions'}
                    size={15}
                  />
                  {l[key]}
                </button>
              )
          )}
        </div>
      )}
      <button
        className="hist-report"
        onClick={openReport}
        disabled={disabled}
        data-tip={
          searching
            ? t('正在筛选…', 'Filtering…')
            : disabled
              ? t('这些记录没有计入报告的时长', 'No credited listening time in these plays')
              : caption
        }
      >
        <Icon name={reportIcon} size={17} />
        {caption}
      </button>
    </div>
  )
}
