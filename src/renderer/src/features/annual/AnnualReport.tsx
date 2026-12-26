import { AccountLink } from '../accounts/AccountNavigation'
import { BusyIcon } from '../../ui/BusyIcon'
import { SegmentNav } from '../../ui/SegmentNav'
import { Choice } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { recordHistory } from '../../../../shared/playHistory'
import { useMotion } from '../../lib/useMotion'
import { Reveal, useDisclosureViewport } from '../../ui/Disclosure'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { HistoryDrill, ReportSelection } from '../../../../core/historyView'
import { Icon as Glyph } from '../../ui/Controls'
import {
  AudioLines,
  RotateCw,
  Disc3,
  Sparkles,
  Headphones,
  Moon,
  Sun,
  Sunrise,
  Sunset
} from 'lucide-react'
import type { ListeningReport } from '../../../../core/listening'
import { canAttemptPlayback } from '../../../../shared/sources'
import type { Shared } from '../../App'
import { api } from '../../audio/audio'
import { amount, highlights, sleeve, timeLabel } from './annualArt'
import { AnnualStory, Calendar } from './AnnualStory'
import { ReportRange } from './ReportRange'
import { localDay, type Query } from '../../../../core/listeningRange'
import { axisLabel, periodTitle, recordStamp, spanLabel, trendTitle, tickVisible } from './reportLabels'
import './annual.css'
import { ListeningInsights } from './ListeningInsights'
import { daysHeard } from './InsightTracks'
import { WeekdayDistribution } from './WeekdayDistribution'
import './listeningPatterns.css'

export type ReportBookmark = {
  query?: Query
  selection?: ReportSelection
  fullReport?: boolean
  metric?: 'time' | 'average' | 'count'
  segment?: number
  artists?: boolean
  byDays?: boolean
  footprints?: boolean
  matrix?: boolean
  weekCell?: number
  bucket?: number
  scroll?: number
  anchor?: string
  info?: boolean
}
type Props = Pick<Shared, 's' | 'en' | 'send' | 'open'> & {
  library: () => void
  bookmark: ReportBookmark
  visitHistory?: (input: HistoryDrill) => void
}
function Artwork({ year }: { year: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!.getContext('2d')!
    c.setTransform(2, 0, 0, 2, 0, 0)
    c.clearRect(0, 0, 700, 616)
    c.translate(0, 154)
    sleeve(c, year)
  }, [year])
  return <canvas aria-hidden="true" ref={ref} width={1400} height={1232} />
}

export function AnnualReport(props: Props & { back?: () => void }) {
  const { s, en } = props
  const { reduce } = useMotion(s.prefs)
  const { bookmark } = props
  const page = useRef<HTMLDivElement>(null)
  useDisclosureViewport(page, 'annual')
  const [selection, limit] = useState(bookmark.fullReport ? undefined : bookmark.selection)
  const [query, change] = useState<Query>(() => bookmark.query ?? { kind: 'year', day: localDay() })
  function choose(q: Query) {
    Object.assign(bookmark, {
      query: q,
      segment: undefined,
      metric: undefined,
      bucket: undefined,
      artists: false,
      byDays: false,
      footprints: false,
      matrix: false,
      weekCell: undefined,
      anchor: undefined,
      scroll: 0
    })
    change(q)
  }
  const key = JSON.stringify(query)
  const [report, update] = useState<ListeningReport>()
  const [error, failed] = useState(false)
  const [retry, reload] = useState(0)
  const [info, show] = useState(!!bookmark.info)
  const [story, present] = useState<{ data: ListeningReport; studio: boolean }>()
  const enabled = recordHistory(s) && s.prefs.historyReports
  const t = (zh: string, eng: string) => (en ? eng : zh)
  useEffect(() => {
    let live = true
    let latest = 0
    const read = async () => {
      const request = ++latest
      try {
        const data = await api.listeningReport(query, selection?.scope)
        if (!live || request !== latest) return
        update(selection ? { ...data, scoped: true } : data)
        failed(false)
      } catch {
        if (live && request === latest) failed(true)
      }
    }
    void read()
    const timer = s.playing ? window.setInterval(read, 15000) : undefined
    const initial = s.playing ? window.setTimeout(read, 2000) : undefined
    return () => {
      live = false
      window.clearInterval(timer)
      window.clearTimeout(initial)
    }
  }, [query, selection, retry, enabled, s.session, s.playing, s.history.length, s.historyRevision])
  function begin(studio: boolean) {
    if (report?.ms) present({ data: report, studio })
  }
  const ready = report && JSON.stringify(report.query) === key && !error && !!report.scoped === !!selection
  const playCount = ready ? report.scopedPlays : undefined
  const restored = useRef(false)
  useLayoutEffect(() => {
    const el = page.current
    if (!ready || !el || restored.current) return
    restored.current = true
    if (!bookmark.anchor) return
    const fallback = bookmark.anchor.startsWith('week:')
      ? '.report-weekdays button[aria-pressed=true]'
      : bookmark.anchor.startsWith('footprint:')
        ? '.footprint-toggle'
        : '.annual-top button[aria-pressed=true]'
    const target = [...el.querySelectorAll<HTMLElement>('[data-visit]')].find(
      (n) => n.dataset.visit === bookmark.anchor
    ) ?? el.querySelector<HTMLElement>(fallback)
    el.scrollTop = bookmark.scroll ?? 0
    ;(target ?? el.querySelector<HTMLElement>('.annual-head button'))?.focus({ preventScroll: true })
    if (target) {
      const box = target.getBoundingClientRect()
      if (box.top < el.getBoundingClientRect().top || box.bottom > el.getBoundingClientRect().bottom - 100)
        target.scrollIntoView({ block: 'center' })
    }
  }, [ready, bookmark])
  function remember(e: React.SyntheticEvent) {
    const node = (e.target as Element).closest('[data-visit]')
    if (node) bookmark.anchor = node.getAttribute('data-visit') ?? undefined
  }
  const visit =
    props.visitHistory &&
    ((input: HistoryDrill) => {
      bookmark.query = query
      bookmark.info = info
      bookmark.scroll = page.current?.scrollTop
      props.visitHistory?.({ ...input, scope: selection?.scope })
    })
  return (
    <div
      className="annual"
      ref={page}
      onClickCapture={remember}
      onKeyDownCapture={(e) => {
        if (e.key === 'Enter' || e.key === ' ') remember(e)
      }}
    >
      <div className="annual-head">
        {props.back && (
          <button
            className="btn"
            aria-label={t('返回播放历史', 'Back to playback history')}
            data-tip={t('返回播放历史', 'Back to playback history')}
            onClick={props.back}
          >
            <Glyph name="back" size={18} />
          </button>
        )}
        <h1 data-tip={t('报告仅统计本地播放记录', 'Only local plays are counted')}>{t('听歌报告', 'Listening report')}</h1>
        <button
          className="btn"
          aria-label={t('统计说明', 'How it works')}
          data-tip={t('统计说明', 'How it works')}
          aria-expanded={info}
          onClick={() => show(!info)}
        >
          <Glyph name="help" size={16} />
        </button>
        <span className="grow" />
        <AccountLink section={2} en={en} />
        {visit && (
          <button
            className="annual-history"
            data-visit="all"
            disabled={!ready}
            onClick={() => visit({ range: query, total: report?.ms })}
          >
            <Glyph name="rangeHistory" size={16} />
            {t('查看明细', 'View plays')}
          </button>
        )}
        <button
          className="annual-save"
          aria-haspopup="dialog"
          disabled={!ready || !report?.ms}
          data-tip={
            !ready || !report?.ms
              ? t('当前范围暂无可导出的记录', 'No listening data to export')
              : t('选择封面并预览海报', 'Choose a design and preview the poster')
          }
          onClick={() => begin(true)}
        >
          <span aria-hidden="true" className="poster-mark">
            <i />
          </span>
          {t('制作海报', 'Create poster')}
        </button>
      </div>
      {bookmark.selection && (
        <div className={selection ? 'report-scope' : 'report-restore'}>
          {selection ? (
            <>
              <Glyph name="historyReport" />
              <strong data-tip={selection.label}>{selection.label}</strong>
              <span aria-live="polite">
                {playCount !== undefined && playCount !== selection.scope.keys.length && (
                  <b>{t('当前范围 ', 'In range ')}{playCount} / </b>
                )}
                {selection.scope.keys.length +
                  t(
                    ' 条记录 · 仅统计所选播放计入的时长',
                    selection.scope.keys.length === 1
                      ? ' play · credited time only'
                      : ' plays · credited time only'
                  )}
              </span>
            </>
          ) : (
            <span>{t('正在查看完整报告', 'Viewing full report')}</span>
          )}
          <button
            onClick={() => {
              bookmark.fullReport = !!selection
              bookmark.weekCell = undefined
              bookmark.anchor = undefined
              limit(selection ? undefined : bookmark.selection)
            }}
          >
            {!selection && <Glyph name="historyReport" size={15} />}
            {selection
              ? t('切换到完整报告', 'Show full report')
              : t('恢复所选范围', 'Restore selection')}
          </button>
        </div>
      )}
      <ReportRange query={query} choose={choose} years={report?.years ?? []} en={en} />
      <Reveal>
        {info && (
          <div className="annual-info">
            {t(
              '按本地日期统计实际收听时长，包含音频节目，排除视频、暂停和跳过的片段。周一为每周起点。听歌日均仅计算有记录的日期。上期取上一完整自然周期，自定义范围则取此前相同天数。曲目按编号去重，歌手按署名归组。首次记录以本机保留的最早日期和时段为准。跨日或跨时段统计同一曲目在至少两天或两个时段出现的情况，时长占比计入这些曲目的全部收听时长。统计保存在本机，暂停记录会保留历史与报告。旧版统计可能没有逐次播放明细。',
              'Audio and spoken programmes count by local date. Video, pauses and skipped sections are excluded. Weeks start on Monday. Averages use active days. Comparisons use the previous full period or the same number of preceding days for custom dates. Tracks use library IDs and artists use credited names. First recorded means the earliest entry still on this device. Repeat share includes all time spent on tracks heard on multiple days or, for a single day, in multiple time slots. Pausing preserves records and reports. Older totals may have no individual plays.'
            )}
            {t(
              ' 听歌天数按曲目有记录的日期去重，跨午夜的一次播放也可能算两天。间隔按本期首次记录与上次记录的日期差计算。所选报告只在选择内判断首次。星期与时段按计入时长合计。',
              ' Days heard counts distinct dates, so a play crossing midnight can count on two days. Gaps compare the first day in this period with the last one before it. First records in a selection use only selected plays. Weekday cells sum credited time.'
            )}
            {!selection && report?.hasData ? (
              <button
                onClick={async () => {
                  await api.send({ type: 'clearHistory' })
                  reload(retry + 1)
                }}
              >
                <Glyph name="historyClear" size={15} cls="action-symbol" />
                {t('清空播放历史与报告', 'Clear history and reports')}
              </button>
            ) : null}
          </div>
        )}
      </Reveal>
      {story && !!report?.ms && (
        <AnnualStory
          report={story.data}
          studio={story.studio}
          en={en}
          reduce={reduce}
          close={() => present(undefined)}
        />
      )}
      {error ? (
        <button className="pill" onClick={() => reload(retry + 1)}>
          <RotateCw size={15} aria-hidden="true" />
          {t('无法读取报告，重试', 'Could not load. Retry')}
        </button>
      ) : ready && report ? (
        <Edition key={key} {...props} visitHistory={visit} report={report} begin={() => begin(false)} />
      ) : (
        <p role="status"><BusyIcon />{t('正在整理记录…', 'Loading…')}</p>
      )}
    </div>
  )
}

function Edition({
  s,
  en,
  send,
  open,
  library,
  visitHistory,
  bookmark,
  report: r,
  begin
}: Props & { report: ListeningReport; begin: () => void }) {
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const menu = useItemMenu()
  const [artists, setArtist] = useState(!!bookmark.artists)
  const tab = (next: boolean) => {
    bookmark.artists = next
    setArtist(next)
  }
  const [picked, select] = useState<number | undefined>(bookmark.bucket)
  const viewBucket = (index: number) => {
    const item = r.buckets[index]
    visitHistory?.({
      range: { kind: 'custom', day: item.start, end: item.end },
      period: r.step === 'period' ? String(index) : undefined,
      total: item.ms
    })
  }
  const max = Math.max(...r.buckets.map((m) => m.ms))
  const peak = r.buckets.findIndex((m) => m.ms === max)
  const bucket = picked != null && r.buckets[picked]?.ms ? picked : peak
  const focus = r.buckets[bucket]
  const groupLabel = (i: number) => axisLabel(r, i, en, true)
  const periodName = periodTitle(r, en)
  const isDay = r.daily.length === 1
  const [n, unit] = amount(r.ms, en)
  const period = r.periods.indexOf(Math.max(...r.periods))
  const periods = [t('凌晨', 'Night'), t('上午', 'Morning'), t('下午', 'Afternoon'), t('夜晚', 'Evening')]
  const Icon = [Moon, Sunrise, Sun, Sunset][period]
  const playable = (id: string) => canAttemptPlayback(s.tracks[id]) && !s.tracks[id].missing
  const [sortDays, sort] = useState(!!bookmark.byDays)
  const data = r.insights
  const canSort = data && data.dayRange.min !== data.dayRange.max
  const byDays = canSort && sortDays
  const tracks = byDays ? data.dayLeaders : r.tracks
  const ids = tracks.map((row) => row.id).filter(playable)
  const playOne = (id: string) =>
    send({ type: 'play', ids: [id], origin: t('听歌报告', 'Listening report') })
  const actions = { playable, playOne, en, visitHistory }
  const lead = focus.lead
  const play = (index: number) =>
    send({ type: 'play', ids, index, origin: t('听歌报告', 'Listening report') })
  const disabled = !recordHistory(s) || !s.prefs.historyReports
  const h = r.ms ? highlights(r, en) : null
  return (
    <div className="annual-edition">
      <div className={'annual-hero' + (!r.ms ? ' annual-blank' : '')}>
        <Artwork year={recordStamp(r)} />
        <div className="annual-copy">
          <div className="annual-imprint">
            <AudioLines /> LIGHTMUSIC <i /> {periodName}
          </div>
          {r.ms ? (
            <>
              <div className="annual-total">
                <strong>{n}</strong>
                <span>{unit}</span>
              </div>
              <div className="annual-sub">
                {spanLabel(r.range)}
                {!isDay && (
                  <>
                    　·　{t('听歌日均', 'Active day avg.')} {h?.avg}
                  </>
                )}
              </div>
              <div className="annual-facts">
                {[
                  isDay ? [r.artistCount, t('歌手', 'Artists')] : [r.days, t('听歌天数', 'Days')],
                  [r.count, t('听过曲目', 'Tracks')],
                  isDay
                    ? [r.periods.filter(Boolean).length, t('活跃时段', 'Active periods')]
                    : [r.streak, t('最长连续天数', 'Day streak')]
                ].map(([v, key]) => (
                  <div key={key}>
                    <b>{Number(v).toLocaleString()}</b>
                    <span>{key}</span>
                  </div>
                ))}
              </div>
              <button className="annual-begin" onClick={begin}>
                <Sparkles />
                {t('沉浸回顾', 'Play my story')}
              </button>
            </>
          ) : (
            <>
              <strong>{periodName}</strong>
              <h2>
                {disabled
                  ? t('播放历史已关闭', 'History is off')
                  : r.hasData
                    ? t('这段时间没有收听记录', 'No listening in this period')
                    : t('从第一首歌开始', 'It starts with one song')}
              </h2>
              <p>
                {disabled
                  ? t(
                      '请开启记录与报告统计，将最近播放上限设为正数，并退出隐私播放。',
                      'Enable recording and reports, set a positive recent limit and turn off private playback.'
                    )
                  : r.hasData
                    ? spanLabel(r.range) +
                      ' · ' +
                      t(
                        '切换时间范围，或选择全部查看已有记录。',
                        'Change the range or select All to see your records.'
                      )
                    : t(
                        '开始播放后，这里会出现你的听歌报告。旧历史没有日期和时长，仅统计新记录。',
                        'Play a track to start your report. Older history has no dates or listening times.'
                      )}
              </p>
              <button onClick={() => (disabled ? open('settings:local:historyEnabled') : library())}>
                {disabled ? <Glyph name="librarySettings" /> : <Headphones />}
                {disabled ? t('打开设置', 'Open settings') : t('去听歌', 'Open library')}
              </button>
            </>
          )}
        </div>
      </div>
      {r.ms ? (
        <>
          <ListeningInsights report={r} bookmark={bookmark} {...actions} />
          <div className="annual-panels">
            <div className="annual-trends">
              <div className="annual-heading">
                <h2>{trendTitle(r.step, en)}</h2>
                <span>{t('听歌时长', 'Listening time')}</span>
              </div>
              <div
                className="annual-chart"
                style={{ gridTemplateColumns: 'repeat(' + r.buckets.length + ', minmax(0,1fr))' }}
                role="group"
                aria-label={trendTitle(r.step, en)}
              >
                {r.buckets.map((v, i) => (
                  <button
                    key={i}
                    disabled={!v.ms}
                    aria-pressed={bucket === i}
                    data-tip={groupLabel(i) + ' · ' + timeLabel(v.ms, en)}
                    aria-label={groupLabel(i) + ' · ' + timeLabel(v.ms, en)}
                    onClick={() => {
                      bookmark.bucket = i
                      select(i)
                    }}
                  >
                    <span>
                      <i style={{ height: v.ms ? Math.max(4, (100 * v.ms) / max) + '%' : '2px' }} />
                    </span>
                    <small>{tickVisible(i, r.buckets.length) ? axisLabel(r, i, en) : '\u00a0'}</small>
                  </button>
                ))}
              </div>
              {visitHistory && (
                <button
                  className="annual-history bucket-detail"
                  data-visit="trend"
                  onClick={() => viewBucket(bucket)}
                >
                  <Glyph name="rangeHistory" size={15} />
                  {groupLabel(bucket)} · {t('查看播放', 'View plays')}
                </button>
              )}
              <div className="annual-bucket" aria-live="polite">
                <b>
                  {groupLabel(bucket)} · {timeLabel(focus.ms, en)}
                </b>
                {bucket === peak && <small>{t('时长最高', 'Peak')}</small>}
                {lead && (
                  <button
                    disabled={!playable(lead.id)}
                    data-tip={
                      playable(lead.id)
                        ? t('播放', 'Play') + ' · ' + lead.title
                        : t('曲库中已无可播放版本', 'No playable version in your library')
                    }
                    onClick={() => playOne(lead.id)}
                  >
                    <Glyph name="playSolid" size={16} />
                    <span>{en ? 'Top track · ' + lead.title : '最常听《' + lead.title + '》'}</span>
                  </button>
                )}
              </div>
              {r.previous && (
                <div className="report-compare">
                  <span>
                    {t('上期', 'Previous')} · {spanLabel(r.previous)}
                  </span>
                  <b>{r.previous.ms ? timeLabel(r.previous.ms, en) : t('暂无记录', 'No records')}</b>
                  {visitHistory && !!r.previous.ms && (
                    <button
                      data-visit="previous"
                      className="annual-history"
                      aria-label={t('查看上期明细', 'View previous plays')}
                      data-tip={t('查看上期明细', 'View previous plays')}
                      onClick={() =>
                        visitHistory({
                          range: { kind: 'custom', day: r.previous!.start, end: r.previous!.end },
                          total: r.previous!.ms
                        })
                      }
                    >
                      <Glyph name="rangeHistory" size={15} />
                    </button>
                  )}
                  {r.previous.ms > 0 && (
                    <strong>
                      {r.ms === r.previous.ms
                        ? t('持平', 'Unchanged')
                        : (r.ms > r.previous.ms ? '+' : '−') +
                          timeLabel(Math.abs(r.ms - r.previous.ms), en)}
                    </strong>
                  )}
                </div>
              )}
              {!isDay && (
                <div className="annual-period">
                  <div className="annual-heading">
                    <h2>
                      <Icon />
                      {t('常听时段', 'Listening time of day')}
                    </h2>
                    <b>
                      {periods[period]} · {Math.round((100 * r.periods[period]) / r.ms)}%
                    </b>
                  </div>
                  <div>
                    {r.periods.map((v, i) => (
                      <span key={i} className={period === i ? 'peak' : ''} style={{ flex: v }} />
                    ))}
                  </div>
                  <div className="annual-parts">
                    {periods.map((name, i) => (
                      <button
                        className="annual-period-link"
                        key={i}
                        data-visit={'period-' + i}
                        disabled={!r.periods[i] || !visitHistory}
                        onClick={() =>
                          visitHistory?.({ range: r.query, period: String(i), total: r.periods[i] })
                        }
                        data-tip={
                          String(i * 6).padStart(2, '0') +
                          ':00 – ' +
                          String((i + 1) * 6).padStart(2, '0') +
                          ':00'
                        }
                      >
                        {name}
                        <b>{timeLabel(r.periods[i], en)}</b>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {h && (
                <div className="annual-calendar">
                  <div className="annual-heading">
                    <h2>
                      {isDay
                        ? t('听歌时段', 'Listening hours')
                        : r.daily.length > 366
                          ? t('历年足迹', 'Timeline')
                          : t('听歌日历', 'Calendar')}
                    </h2>
                    <span>
                      {r.days} {t('天', r.days === 1 ? 'day' : 'days')}
                    </span>
                  </div>
                  <Calendar
                    report={r}
                    en={en}
                    initialCell={bookmark.anchor}
                    onOpen={
                      visitHistory
                        ? (i, aggregate) =>
                            aggregate
                              ? viewBucket(i)
                              : visitHistory({
                                  range: { kind: 'day', day: r.range.start + i },
                                  total: r.daily[i]
                                })
                        : undefined
                    }
                  />
                  <dl>
                    {isDay ? (
                      <>
                        <div>
                          <dt>{t('最常收听', 'Peak period')}</dt>
                          <dd>
                            {h.period} · {h.share}%
                          </dd>
                        </div>
                        <div>
                          <dt>{t('常听歌手', 'Top artist')}</dt>
                          <dd>{r.artists[0]?.name || '—'}</dd>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <dt>{t('听得最久的一天', 'Longest listening day')}</dt>
                          <dd>
                            {h.day} · {timeLabel(h.best, en)}
                          </dd>
                        </div>
                        <div>
                          <dt>{t('最长连续区间', 'Longest streak')}</dt>
                          <dd>{h.streak}</dd>
                        </div>
                        <div>
                          <dt>{t('一周听歌高峰', 'Top weekday')}</dt>
                          <dd>
                            {h.weekday} · {timeLabel(h.weekdayMs, en)}
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>
                </div>
              )}
            </div>
            <div className="annual-top">
              <div className="annual-heading">
                <SegmentNav en={en}
                  label={t('收听排行', 'Listening charts')}
                  value={artists ? 'artists' : 'tracks'}
                  options={[
                    ['tracks', t('单曲榜', 'Tracks')],
                    ['artists', t('歌手榜', 'Artists')]
                  ]}
                  icons={[
                    <Glyph key="tracks" name="trackRanking" size={15} cls="action-symbol" />,
                    <Glyph key="artists" name="artistRanking" size={15} cls="action-symbol" />
                  ]}
                  onChange={(key) => tab(key === 'artists')}
                />
                {!artists && (
                  <button className="annual-play" disabled={!ids.length} onClick={() => play(0)}>
                    <Glyph name="chartPlay" />
                    {t('播放榜单', 'Play top tracks')}
                  </button>
                )}
                {artists && (
                  <span>
                    {r.artistCount} {t('组署名', r.artistCount === 1 ? 'artist' : 'artists')}
                  </span>
                )}
              </div>
              <Reveal>
                {!artists && canSort && (
                  <div className="annual-order">
                    <SegmentNav en={en}
                      label={t('单曲榜排序', 'Rank tracks by')}
                      value={byDays ? 'days' : 'time'}
                      options={[['time', t('总时长', 'Time')], ['days', t('听歌天数', 'Days heard')]]}
                      onChange={key => {
                        bookmark.byDays = key === 'days'
                        sort(bookmark.byDays)
                      }}
                    />
                    <span>
                      {byDays
                        ? data.dayRange.tied > 1
                          ? t(data.dayRange.tied + ' 首并列第一', data.dayRange.tied + ' tied for first')
                          : t('按日期去重', 'Distinct dates')
                        : t('按时长累计', 'Total time')}
                    </span>
                  </div>
                )}
              </Reveal>
              <ol>
                {(artists ? r.artists : tracks).map((row, i) => {
                  const track = 'id' in row
                  const days = track && data
                    ? (byDays ? data.dayLeaders : data.timeLeaders)[i].days
                    : 0
                  const index = track ? ids.indexOf(row.id) : -1
                  const title = track ? row.title : row.name
                  const itemKey = track ? 'track:' + row.id : 'artist:' + row.name
                  const visitKey = itemKey
                  const details = () => {
                    bookmark.anchor = visitKey
                    visitHistory?.({
                      range: r.query,
                      track: track ? row.id : undefined,
                      artist: track ? undefined : row.name,
                      total: row.ms
                    })
                  }
                  const desc = track
                    ? row.artist
                    : row.count + t(' 首', row.count === 1 ? ' track' : ' tracks')
                  const cover = track ? s.tracks[row.id]?.cover : undefined
                  const body = (
                    <>
                      <span className="annual-rank">{String(i + 1).padStart(2, '0')}</span>
                      <span className="annual-tile">
                        <Disc3 />
                        {cover && (
                          <img
                            alt=""
                            loading="lazy"
                            src={cover}
                            onError={(e) => {
                              e.currentTarget.hidden = true
                            }}
                          />
                        )}
                      </span>
                      <span className="annual-title">
                        <b>{title}</b>
                        <small>{desc}</small>
                      </span>
                      <span className="annual-length">
                        {byDays && !!days ? daysHeard(days, en) : timeLabel(row.ms, en)}
                        {!!days && <small>{byDays ? timeLabel(row.ms, en) : daysHeard(days, en)}</small>}
                      </span>
                    </>
                  )
                  return (
                    <li key={itemKey} className="annual-history-rank"
                      {...((track || visitHistory) && menu.bind(itemKey))}>
                      {menu.render(itemKey, title, () => (
                        <>
                          {track && (
                            <Choice icon="play" disabled={index < 0} click={() => play(index)}>
                              {t('播放', 'Play')}
                            </Choice>
                          )}
                          {visitHistory && (
                            <Choice icon="rangeHistory" click={details}>
                              {t('查看播放明细', 'View plays')}
                            </Choice>
                          )}
                        </>
                      ))}
                      {track ? (
                        <button
                          className="annual-row"
                          disabled={index < 0}
                          onClick={() => play(index)}
                          data-tip={
                            index < 0
                              ? t('曲库中已无可播放版本', 'No playable version in your library')
                              : title + ' · ' + desc
                          }
                        >
                          {body}
                        </button>
                      ) : (
                        <div className="annual-row" data-tip={title}>
                          {body}
                        </div>
                      )}
                      {visitHistory && (
                        <button
                          className="annual-history"
                          aria-label={t('查看播放明细', 'View plays') + ' · ' + title}
                          data-tip={t('查看播放明细', 'View plays')}
                          data-visit={visitKey}
                          onClick={details}
                        >
                          <Glyph name="rangeHistory" size={16} />
                        </button>
                      )}
                    </li>
                  )
                })}
              </ol>
              <Reveal>
                {artists && !r.artists.length && <p>{t('还没有标注歌手的曲目', 'No artist credits yet')}</p>}
              </Reveal>
              {r.daily.length >= 7 && <WeekdayDistribution report={r} bookmark={bookmark} {...actions} />}
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}
