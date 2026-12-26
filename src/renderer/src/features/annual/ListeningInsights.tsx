import { SegmentNav } from '../../ui/SegmentNav'
import { Icon } from '../../ui/Controls'
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { ReportBookmark } from './AnnualReport'
import { Reveal, DisclosureLabel } from '../../ui/Disclosure'
import { FootprintDetails, type InsightActions } from './InsightTracks'
import { TrackContinuity } from './ReportPatterns'
import { ChartNoAxesCombined } from 'lucide-react'
import type { ListeningReport } from '../../../../core/listening'
import { amount, timeLabel } from './annualArt'
import { segmentLabel, segmentTitle } from './reportLabels'
import './insights.css'

type Props = { report: ListeningReport; en: boolean }
type Metric = 'time' | 'average' | 'count'
const percent = (n: number, total: number) => Math.round((n * 100) / total) + '%'
export function ListeningInsights({
  report: r,
  en,
  visitHistory,
  bookmark,
  playable,
  playOne
}: Props & InsightActions & { bookmark: ReportBookmark }) {
  const [chosen, pick] = useState<number | undefined>(bookmark.segment)
  const select = (i?: number) => {
    bookmark.segment = i
    pick(i)
  }
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const { segments, by, firstTracks, repeatedTracks, returningTracks } = r.breakdown
  const [view, setView] = useState<Metric>(bookmark.metric || 'time')
  const selected = useRef<HTMLButtonElement>(null)
  const day = by === 'hour'
  const metric = day && view === 'average' ? 'time' : view
  const metrics: [Metric, string][] = [
    ['time', t('总时长', 'Time')],
    ['average', t('听歌日均', 'Per active day')],
    ['count', t('曲目数', 'Tracks')]
  ]
  const values = segments.map(({ ms, count, days }) => {
    if (metric === 'average') return days ? ms / days : 0
    return metric === 'count' ? count : ms
  })
  const max = Math.max(...values)
  const index = chosen !== undefined && segments[chosen]?.ms ? chosen : values.indexOf(max)
  const part = segments[index]
  useLayoutEffect(() => {
    const button = selected.current
    const plot = button?.parentElement
    if (!button || !plot || plot.scrollWidth <= plot.clientWidth) return
    const { left, right } = button.getBoundingClientRect()
    const bounds = plot.getBoundingClientRect()
    if (left < bounds.left || right > bounds.right)
      plot.scrollLeft += (left + right - bounds.left - bounds.right) / 2
  }, [index, by, segments.length])
  const trackLabel = (n: number) => n + ' ' + t('首', n === 1 ? 'track' : 'tracks')
  const format = (n: number) => {
    if (metric === 'count') return trackLabel(n)
    return metric === 'average' ? t('日均 ', 'Per active day ') + timeLabel(n, en) : timeLabel(n, en)
  }
  const all = r.query.kind === 'all'
  const [expanded, expand] = useState(!!bookmark.footprints)
  const toggle = useRef<HTMLButtonElement>(null)
  const details = r.insights && (!all || r.scoped) ? r.insights : undefined
  function setExpanded(open: boolean) {
    bookmark.footprints = open
    expand(open)
  }
  const facts = [
    [all ? t('歌手署名', 'Artists') : r.scoped ? t('所选内首次记录', 'First in selection') : t('首次记录', 'First recorded'), all ? r.artistCount : firstTracks],
    [day ? t('跨时段听过', 'Multiple periods') : t('跨日听过', 'Multiple days'), repeatedTracks],
    [
      r.previous?.ms
        ? t('上期也听过', 'Also last period')
        : t(day ? '跨时段时长占比' : '跨日时长占比', 'Repeat share'),
      r.previous?.ms ? returningTracks : percent(r.breakdown.repeatedMs, r.ms)
    ]
  ]
  return (
    <section className="report-insights" aria-label={segmentTitle(by, en)}
      onKeyDown={e => {
        if (e.key === 'Escape' && expanded && !e.defaultPrevented) {
          e.stopPropagation()
          setExpanded(false)
          toggle.current?.focus()
        }
      }}>
      <div className="insight-plot">
        <div className="insight-heading">
          <h2>
            <ChartNoAxesCombined size={17} />
            {segmentTitle(by, en)}
          </h2>
          <SegmentNav en={en}
            label={t('对比指标', 'Compare by')}
            options={metrics.filter(([key]) => !day || key !== 'average')}
            value={metric}
            onChange={(key) => {
              bookmark.metric = key
              setView(key)
              select(undefined)
            }}
          />
        </div>
        <div className="insight-bars">
          {segments.map(({ label, ms }, i) => {
            const name = segmentLabel(by, label, en)
            const detail = name + ' · ' + format(values[i])
            return (
              <button
                ref={index === i ? selected : undefined}
                key={label}
                disabled={!ms}
                aria-pressed={i === index}
                onClick={() => select(i)}
                aria-label={detail}
                data-tip={detail}
              >
                <i>
                  <b style={{ width: (values[i] / max) * 100 + '%' }} />
                </i>
                <span>{name}</span>
              </button>
            )
          })}
        </div>
        <div aria-live="polite" className="insight-detail">
          <strong>{segmentLabel(by, part.label, en)}</strong>
          <strong>{format(values[index])}</strong>
          <span>{metric === 'time' ? percent(part.ms, r.ms) : timeLabel(part.ms, en)}</span>
          {metric !== 'count' && <span>{trackLabel(part.count)}</span>}
          {!day && (
            <span>
              {part.days} {t('天', part.days === 1 ? 'day' : 'days')}
            </span>
          )}
          <span>
            {r.scoped ? t('所选内首次记录 ', 'First in selection ') : t('首次记录 ', 'First recorded ')}
            {part.fresh}
          </span>
          {visitHistory && (
            <button
              data-visit="segment"
              className="annual-history"
              onClick={() =>
                visitHistory({
                  range: r.query,
                  total: part.ms,
                  ...(day
                    ? { period: String(part.label) }
                    : { segment: { by, label: part.label, span: r.range } })
                })
              }
            >
              <Icon name="rangeHistory" size={14} />
              {t('查看分段明细', 'View segment')}
            </button>
          )}
        </div>
      </div>
      <div className="insight-summary">
        <div className="insight-heading">
          <h2>{t('曲目足迹', 'Track history')}</h2>
          {details ? (
            <button
              className="annual-history footprint-toggle"
              data-visit="footprints"
              ref={toggle}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <DisclosureLabel
                expanded={expanded}
                more={t('按上次记录分组', 'Group by last record')}
                less={t('收起分组', 'Hide groups')}
              />
            </button>
          ) : <span>{t('按曲目去重', 'Distinct tracks')}</span>}
        </div>
        <dl>
          {facts.map(([title, value]) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {r.insights?.patterns && <TrackContinuity en={en} patterns={r.insights.patterns} />}
      <Reveal className="footprint-reveal">
        {details && expanded && (
          <FootprintDetails report={r} data={details} en={en} playable={playable} playOne={playOne} visitHistory={visitHistory} />
        )}
      </Reveal>
    </section>
  )
}

export function DiscoveryChapter({ report: r, en }: Props) {
  const { segments, by, firstTracks, repeatedTracks, repeatedMs } = r.breakdown
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const max = Math.max(...segments.map((s) => s.ms))
  const lead = segments.find((s) => s.ms === max)!
  const [v, unit] = amount(lead.ms, en)
  const list =
    segments.length <= 6
      ? segments
      : segments
          .filter((s) => s.ms)
          .sort((a, b) => b.ms - a.ms)
          .slice(0, 5)
  return (
    <>
      <div className="story-copy">
        <div className="story-kicker">
          {segmentTitle(by, en)}　/　{t('收听高峰', 'Peak')}
        </div>
        <h2>{segmentLabel(by, lead.label, en)}</h2>
        <div className="story-figure">
          {v}
          <small>{unit}</small>
        </div>
        <p>
          {r.query.kind === 'all'
            ? t(
                '共听过 ' + r.count + ' 首曲目。',
                r.count + (r.count === 1 ? ' distinct track.' : ' distinct tracks.')
              )
            : r.scoped
            ? t(
                '所选播放中有 ' + firstTracks + ' 首歌在这段时间首次出现。',
                firstTracks + ' tracks first appeared in this period within your selection.'
              )
            : t(
                '有 ' + firstTracks + ' 首歌首次出现在本机记录里。',
                firstTracks + (firstTracks === 1 ? ' track' : ' tracks') + ' first recorded in this period.'
              )}
        </p>
        <p>
          {t(
            repeatedTracks +
              ' 首歌在不同' +
              (by === 'hour' ? '时段' : '日期') +
              '出现，占总时长 ' +
              percent(repeatedMs, r.ms) +
              '。',
            repeatedTracks +
              (repeatedTracks === 1 ? ' track' : ' tracks') +
              ' heard across multiple ' +
              (by === 'hour' ? 'periods' : 'days') +
              ' · ' +
              percent(repeatedMs, r.ms) +
              ' of listening time.'
          )}
        </p>
      </div>
      <div className="story-graphic story-segments">
        <div className="story-kicker">
          {segments.length > 6 ? t('时长排行', 'By listening time') : segmentTitle(by, en)}
        </div>
        {list.map(({ label, ms, count }, i) => (
          <div key={label} style={{ '--i': i } as CSSProperties}>
            <b>{segmentLabel(by, label, en)}</b>
            <span>
              {count} {t('首', count === 1 ? 'track' : 'tracks')}　·　{timeLabel(ms, en)}
            </span>
            <i>
              <strong style={{ width: (100 * ms) / max + '%' }} />
            </i>
          </div>
        ))}
      </div>
    </>
  )
}
