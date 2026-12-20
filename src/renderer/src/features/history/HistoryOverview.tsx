import { useMemo } from 'react'
import { dayDate, isoDay } from '../../../../core/listeningRange'
import type { HistoryFilter, HistoryIndex, HistoryRow } from '../../../../core/historyView'
import { spanLabel } from '../annual/reportLabels'
import { bounds } from '../../../../core/listeningRange'
import { Icon } from '../../ui/Controls'
import { amount } from './HistoryDetail'
import { labels, type FilterChange } from './HistoryFilters'

export function HistoryOverview({
  en,
  today,
  data,
  week,
  comparable,
  f,
  rows,
  mode,
  openReport,
  disabled,
  caption,
  change
}: {
  en: boolean
  comparable: boolean
  today: number
  data: HistoryIndex
  week?: { days: number[]; ms: number; count: number }
  f: HistoryFilter
  rows: HistoryRow[]
  mode: 'week' | 'period' | 'results' | 'picked' | 'report'
  openReport: () => void
  disabled: boolean
  caption: string
  change: FilterChange
}) {
  const t = (a: string, b: string) => (en ? b : a)
  const l = labels(en)
  const days = week?.days ?? data.days
  const peak = Math.max(...days, 1)
  const stats = useMemo(() => {
    let ms = 0,
      credited = 0
    const tracks = new Set<string>()
    for (const row of rows) {
      tracks.add(row.id)
      ms += row.contribution ?? row.ms
      credited += row.contribution ?? Object.values(row.slots).reduce((a, b) => a + b, 0)
    }
    return { ms, credited, tracks: tracks.size }
  }, [rows])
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
        ? t('已选播放', 'Selected plays')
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
          <strong>{amount(time, en)}</strong>
          <span>
            {count + t(' 首', count === 1 ? ' track' : ' tracks')} <i />{' '}
            {plays + t(' 条', plays === 1 ? ' play' : ' plays')}
          </span>
        </div>
        {info && <small className="hist-coverage">{info}</small>}
      </div>
      {seven ? (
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
      ) : (
        <div className="hist-ratio" aria-hidden="true">
          <span
            style={{
              width:
                Math.min(
                  100,
                  (100 * stats.credited) /
                    Math.max(1, drill && comparable ? (f.expectedMs ?? stats.credited) : stats.ms)
                ) + '%'
            }}
          />
        </div>
      )}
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
          disabled ? t('这些记录没有计入报告的时长', 'No credited listening time in these plays') : caption
        }
      >
        <Icon name="historyReport" size={17} />
        {caption}
      </button>
    </div>
  )
}
