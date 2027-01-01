import { ListViewport } from '../../ui/ListViewport'
import { useLayoutEffect, useRef } from 'react'
import type { HistoryMemory } from './useHistoryMemory'
import { Icon } from '../../ui/Controls'
import { Disc3 } from 'lucide-react'
import { NavigationRow } from '../../ui/NavigationRow'
import type { Track } from '../../../../shared/model'
import { isoDay } from '../../../../core/listeningRange'
import { canReportRow, dayOf, type HistoryRow } from '../../../../core/historyView'
import { completion, statusOf, canResume, type HistoryEvent as Row } from '../../../../shared/playHistory'
import { labels } from './HistoryFilters'
import { sourceName } from './useHistory'
import { savedCredits, type VisitCredit } from '../../../../shared/trackCredits'
import { TrackLinks } from '../tracks/TrackLinks'

export function clock(seconds: number) {
  const n = Math.max(0, Math.floor(seconds))
  return [n >= 3600 ? Math.floor(n / 3600) : undefined, Math.floor((n % 3600) / 60), n % 60]
    .filter((v) => v !== undefined)
    .map((v, i) => String(v).padStart(i ? 2 : 1, '0'))
    .join(':')
}
export function amount(ms: number, en: boolean) {
  const n = Math.floor(ms / 60000)
  return n >= 60
    ? Math.floor(n / 60) + (en ? ' h ' : ' 小时 ') + (n % 60) + (en ? ' min' : ' 分')
    : n
      ? n + (en ? ' min' : ' 分钟')
      : Math.floor(ms / 1000) + (en ? ' sec' : ' 秒')
}
export function timestamp(e: Row, today: number, en: boolean, full = false) {
  if (!e.started) return labels(en).early
  const day = dayOf(e)
  const date = full
    ? isoDay(day)
    : day === today
      ? en
        ? 'Today'
        : '今天'
      : day === today - 1
        ? en
          ? 'Yesterday'
          : '昨天'
        : isoDay(day).slice(0, 4) === isoDay(today).slice(0, 4)
          ? isoDay(day).slice(5)
          : isoDay(day)
  return date + ' ' + new Date(e.started).toTimeString().slice(0, 5)
}
export function Art({ track, eventKey }: { track?: Track; eventKey: string }) {
  return (
    <span className="hist-art" data-entity-key={'history:' + eventKey}>
      <Disc3 size={21} />
      {track?.cover && (
        <img
          key={track.cover}
          src={track.cover}
          loading="lazy"
          alt=""
          onError={(e) => {
            e.currentTarget.hidden = true
          }}
        />
      )}
    </span>
  )
}
export function HistoryDetail({
  details,
  row,
  events,
  track,
  en,
  today,
  skip,
  close,
  drill,
  report,
  memory,
  replay,
  choose,
  available,
  lookup
}: {
  row: HistoryRow
  details: VisitCredit
  events: Row[]
  track?: Track
  en: boolean
  today: number
  skip: number
  close: () => void
  drill: () => void
  report: () => void
  memory: HistoryMemory
  replay: (e: Row, position: number) => void
  choose: (e: Row) => void
  available: boolean
  lookup: (term: string) => void
}) {
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const target = document.activeElement as HTMLElement | null
    const el = panel.current
    if (!el) return
    el.scrollTop = memory.drawerTop ?? 0
    const trigger = memory.focus === 'detail' ? el.querySelector<HTMLElement>('.hist-track-report') : null
    ;(trigger ?? el).focus({ preventScroll: true })
    return () => {
      if (target?.isConnected) target.focus({ preventScroll: true })
    }
  }, [])
  const days = Array<number>(30).fill(0)
  let ms = 0,
    completed = 0
  for (const e of events) {
    ms += e.ms
    if (statusOf(e, skip) === 'complete') completed++
    const i = dayOf(e) - today + 29
    if (i >= 0 && i < 30) days[i]++
  }
  const peak = Math.max(1, ...days)
  const recording = savedCredits(row, track)
  const info: [string, React.ReactNode][] = [
    [t('艺术家', 'Artist'), recording.artist && <TrackLinks track={recording} en={en} only="artists" navigate={details} />],
    [t('专辑', 'Album'), recording.album && !(recording.video && recording.album === 'MV') &&
      <TrackLinks track={recording} en={en} only="album" navigate={details} />],
    [t('来源', 'Source'), [sourceName(row.source, en), row.origin].filter(Boolean).join(' · ')],
    [
      t('音质', 'Quality'),
      [
        row.quality,
        track?.sampleRate && track.sampleRate / 1000 + ' kHz',
        track?.bitDepth && track.bitDepth + ' bit'
      ]
        .filter(Boolean)
        .join(' · ')
    ],
    [t('曲长', 'Duration'), row.duration ? clock(row.duration) : '—'],
    [t('本次实听', 'Listened'), row.started ? amount(row.ms, en) : '—'],
    [
      t('计入报告', 'In reports'),
      row.started
        ? amount(
            Object.values(row.slots).reduce((a, b) => a + b, 0),
            en
          )
        : '—'
    ],
    ...(row.contribution !== undefined
      ? [[t('当前范围内', 'In this range'), amount(row.contribution, en)] as [string, string]]
      : []),
    [t('收听进度', 'Playhead'), row.position ? clock(row.position) : '—'],
    [
      t('本次听完度', 'Coverage'),
      row.started && row.duration ? Math.round(completion(row) * 100) + '%' : '—'
    ],
    [t('首次记录', 'First recorded'), events.length ? timestamp(events.at(-1)!, today, en, true) : '—'],
    [t('最近记录', 'Last recorded'), events.length ? timestamp(events[0], today, en, true) : '—']
  ]
  return (
    <ListViewport
      as="section" en={en}
      className="hist-detail"
      data-cover-viewport=""
      role="region"
      aria-label={t('收听详情', 'Play details')}
      tabIndex={-1}
      ref={panel}
      onScroll={(e) => {
        memory.drawerTop = e.currentTarget.scrollTop
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          close()
        }
      }}
    >
      <div className="hist-detail-head">
        <b>{t('收听详情', 'Play details')}</b>
        <button aria-label={t('关闭详情', 'Close details')} onClick={close}>
          <Icon name="close" size={17} />
        </button>
      </div>
      <Art track={track} eventKey={row.key} />
      <h3>{row.title || track?.title || t('曲目已失效', 'Unavailable track')}</h3>
      <div className="hist-play-actions">
        {available ? (
          <>
            <button onClick={() => replay(row, 0)}>
              <Icon name="playFromStart" size={14} />
              {t('从头播放', 'Restart')}
            </button>
            {canResume(row) && (
              <button onClick={() => replay(row, row.position)}>
                <Icon name="resumeTrack" size={15} />
                {t('继续', 'Resume')} · {clock(row.position)}
              </button>
            )}
          </>
        ) : (
          <button onClick={() => lookup(row.title + ' ' + row.artist)}>
            <Icon name="findTrack" size={15} />
            {t('查找其他版本', 'Find another version')}
          </button>
        )}
      </div>
      {events.length ? (
        <>
          <div className="hist-numbers">
            <span>
              <b>{events.length}</b>
              {t('播放', 'Plays')}
            </span>
            <span>
              <b>{amount(ms, en)}</b>
              {t('累计', 'Total')}
            </span>
            <span>
              <b>{Math.round((completed / events.length) * 100)}%</b>
              {t('完播率', 'Completed')}
            </span>
          </div>
          <div className="hist-spark" aria-label={t('近 30 天播放次数', 'Plays over 30 days')}>
            {days.map((n, i) => (
              <i
                key={i}
                data-tip={isoDay(today - 29 + i) + ' · ' + n}
                style={{ height: Math.max(5, (100 * n) / peak) + '%', opacity: n ? 1 : 0.2 }}
              />
            ))}
          </div>
          <small>{t('近 30 天播放次数', 'Plays over 30 days')}</small>
        </>
      ) : (
        <p>
          {t(
            '早期记录缺少播放时间，不参与次数与时长统计。',
            'Older entries have no timestamp or listening totals.'
          )}
        </p>
      )}
      {events.some(canReportRow) && (
        <button className="hist-track-report" onClick={report}>
          <Icon name="songReport" size={16} />
          {t('查看单曲报告', 'Track report')}
        </button>
      )}
      <dl>
        {info.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd className="credit-line">{value || '—'}</dd>
          </div>
        ))}
      </dl>
      {!!events.length && (
        <>
          <NavigationRow
            className="hist-drill"
            icon="history"
            label={t('查看这首歌的全部播放', 'All plays of this track')}
            onClick={drill}
          />
          {events.slice(0, 8).map((e) => (
            <button
              key={e.key}
              className="hist-stamp"
              aria-pressed={row.key === e.key}
              onClick={() => choose(e)}
            >
              {timestamp(e, today, en, true)}
              <span>{amount(e.ms, en)}</span>
            </button>
          ))}
        </>
      )}
    </ListViewport>
  )
}
