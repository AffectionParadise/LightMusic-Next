import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { ListeningReport } from '../../../../core/listening'
import type { WeekCell } from '../../../../core/listeningInsights'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { SegmentNav } from '../../ui/SegmentNav'
import { timeLabel } from './annualArt'
import type { ReportBookmark } from './AnnualReport'
import { daysHeard, InsightTrack, type InsightActions } from './InsightTracks'

const week = [1, 2, 3, 4, 5, 6, 0]
const slots = ['00–06', '06–12', '12–18', '18–24']
const byDay = week.flatMap((w) => slots.map((_, p) => w * 4 + p))
const byPeriod = slots.flatMap((_, p) => week.map((w) => w * 4 + p))
const weekday = (w: number, en: boolean) =>
  en ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][w] : '周' + '日一二三四五六'[w]

type Props = InsightActions & { report: ListeningReport; bookmark: ReportBookmark }

export function WeekdayDistribution({ report: r, bookmark, ...actions }: Props) {
  const { en } = actions
  const [matrix, show] = useState(!!bookmark.matrix)
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const peak = Math.max(...r.weekdays)
  const cells = r.daily.length >= 14 && r.days >= 2 && r.insights?.cells
  const active = !!cells && matrix
  return (
    <section className="report-weekdays">
      <div className="annual-heading">
        <h2>{t('星期分布', 'By weekday')}</h2>
        <span>
          {t('周末占比', 'Weekend share')} · {Math.round((100 * (r.weekdays[0] + r.weekdays[6])) / r.ms)}%
        </span>
      </div>
      {cells && (
        <SegmentNav
          en={en}
          label={t('星期分布方式', 'Weekday view')}
          value={active ? 'matrix' : 'total'}
          options={[
            ['total', t('合计', 'Total')],
            ['matrix', t('按时段', 'By time of day')]
          ]}
          onChange={(key) => {
            bookmark.matrix = key === 'matrix'
            show(bookmark.matrix)
          }}
        />
      )}
      <Reveal>
        {!active && (
          <ul>
            {week.map((w) => (
              <li key={w} data-peak={r.weekdays[w] === peak}>
                <span>{weekday(w, en)}</span>
                <i>
                  <b style={{ width: (r.weekdays[w] / peak) * 100 + '%' }} />
                </i>
                <span>{timeLabel(r.weekdays[w], en)}</span>
              </li>
            ))}
          </ul>
        )}
      </Reveal>
      <Reveal>{active && <WeekMatrix {...actions} report={r} bookmark={bookmark} cells={cells} />}</Reveal>
    </section>
  )
}

function WeekMatrix({ report, bookmark, cells, ...actions }: Props & { cells: WeekCell[] }) {
  const { en, visitHistory } = actions
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const [chosen, choose] = useState(bookmark.weekCell)
  const [cursor, move] = useState<number>()
  const [announcement, announce] = useState('')
  const grid = useRef<HTMLDivElement>(null)
  const peak = Math.max(...cells.map((c) => c.ms))
  const peaks = byDay.filter((i) => cells[i].ms === peak)
  const selected = chosen !== undefined && cells[chosen]?.ms ? chosen : peaks[0]
  const current = cursor !== undefined && cells[cursor]?.ms ? cursor : selected
  const { ms, lead } = cells[selected]
  const hour = peak >= 1000 * 60000
  const label = (i: number) => weekday(Math.floor(i / 4), en) + ' ' + slots[i % 4] + t(' 时', ' h')
  const summary = (i: number) =>
    [
      label(i),
      timeLabel(cells[i].ms, en),
      daysHeard(cells[i].days, en),
      cells[i].ms === peak ? (peaks.length > 1 ? t('并列最高', 'Joint peak') : t('时长最高', 'Peak')) : ''
    ]
      .filter(Boolean)
      .join(' · ')
  const drill = {
    range: report.query,
    weekday: String(Math.floor(selected / 4)),
    period: String(selected % 4),
    total: ms
  }
  function focus(i: number) {
    move(i)
    grid.current?.querySelector<HTMLButtonElement>('[data-cell="' + i + '"]')?.focus()
  }
  function navigate(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (e.key === 'Escape' && i !== selected) {
      e.stopPropagation()
      focus(selected)
      return
    }
    // Keep focus on the same cell when CSS transposes a compact matrix.
    const compact = getComputedStyle(grid.current!).getPropertyValue('--transpose').trim() === '1'
    const order = compact ? byDay : byPeriod
    const cols = compact ? 4 : 7
    const steps: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: cols,
      ArrowUp: -cols,
      Home: 1,
      End: -1
    }
    if (!Object.hasOwn(steps, e.key)) return
    e.preventDefault()
    const step = steps[e.key]
    let pos = e.key === 'Home' ? 0 : e.key === 'End' ? order.length - 1 : order.indexOf(i) + step
    while (pos >= 0 && pos < order.length) {
      const next = order[pos]
      if (cells[next].ms) return focus(next)
      pos += step
    }
  }
  return (
    <div className="week-matrix">
      <div
        ref={grid}
        className="week-grid"
        role="group"
        aria-label={t('星期与时段', 'Weekday and time of day')}
      >
        <span>{hour ? t('小时', 'h') : t('分钟', 'min')}</span>
        {week.map((w, i) => (
          <span className="week-axis" key={w} style={{ '--w': i + 2 } as CSSProperties}>
            {weekday(w, en)}
          </span>
        ))}
        {slots.map((slot, p) => (
          <span className="period-axis" key={slot} style={{ '--p': p + 2 } as CSSProperties}>
            {slot}
          </span>
        ))}
        {byPeriod.map((i) => {
          const n = cells[i].ms
          const text = n ? summary(i) : label(i) + t(' · 暂无记录', ' · No records')
          const amount = Math.floor(n / (hour ? 3600000 : 60000))
          return (
            <button
              key={i}
              data-cell={i}
              data-peak={n === peak}
              style={
                {
                  '--w': week.indexOf(Math.floor(i / 4)) + 2,
                  '--p': (i % 4) + 2,
                  '--strength': (n / peak) * 40 + '%'
                } as CSSProperties
              }
              aria-label={text}
              data-tip={text}
              disabled={!n}
              aria-pressed={selected === i}
              tabIndex={current === i ? 0 : -1}
              onKeyDown={(e) => navigate(e, i)}
              onClick={() => {
                bookmark.weekCell = i
                choose(i)
                move(i)
                announce(summary(i))
              }}
            >
              {n ? amount || '<1' : '–'}
            </button>
          )
        })}
      </div>
      <span className="week-announcement" role="status">
        {announcement}
      </span>
      <div className="week-detail">
        <strong>{summary(selected)}</strong>
        {visitHistory && (
          <button
            className="annual-history"
            data-visit={'week:' + selected}
            aria-label={t('查看播放明细', 'View plays') + ' · ' + label(selected)}
            onClick={() => visitHistory(drill)}
          >
            <Icon name="rangeHistory" size={15} />
            {t('查看明细', 'View plays')}
          </button>
        )}
      </div>
      {lead && (
        <InsightTrack
          {...actions}
          track={lead}
          anchor={'week:' + selected}
          drill={drill}
          caption={t('时段代表曲', 'Top track') + ' · ' + timeLabel(lead.ms, en)}
        />
      )}
    </div>
  )
}
