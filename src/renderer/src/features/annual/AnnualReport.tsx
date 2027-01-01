import { ListViewport } from '../../ui/ListViewport'
import { AccountLink } from '../accounts/AccountNavigation'
import { BusyIcon } from '../../ui/BusyIcon'
import { recordHistory } from '../../../../shared/playHistory'
import { useMotion } from '../../lib/useMotion'
import { Reveal, useDisclosureViewport } from '../../ui/Disclosure'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { HistoryDrill } from '../../../../core/historyView'
import { Icon as Glyph } from '../../ui/Controls'
import { AudioLines, CalendarDays, RotateCw, Sparkles, Headphones } from 'lucide-react'
import { Choice, MenuButton } from '../../ui/Popups'
import type { ListeningReport } from '../../../../core/listening'
import { canAttemptPlayback } from '../../../../shared/sources'
import type { Shared } from '../../lib/appContract'
import { api } from '../../audio/audio'
import { amount, highlights, sleeve, timeLabel } from './annualArt'
import { enterArtwork } from './annualMotion'
import { AnnualStory } from './AnnualStory'
import { ReportRange } from './ReportRange'
import { localDay, type Query } from '../../../../core/listeningRange'
import { periodTitle, recordStamp, spanLabel } from './reportLabels'
import './annual.css'
import { ListeningInsights } from './ListeningInsights'
import { ReportRankings } from './ReportRankings'
import { ReportTrends } from './ReportTrends'
import { changeReportRange, type ReportBookmark } from './reportBookmark'
import { PlaybackBreakdown } from './PlaybackBreakdown'
import { LibraryBreakdown } from './LibraryBreakdown'
import type { PanelControls } from './ReportPanel'
import { readReport } from './readReport'
import './listeningPatterns.css'
import './reportPatterns.css'

export type { ReportBookmark }

function useReportPanel(bookmark: ReportBookmark, key: 'plays' | 'catalog', retry: () => void) {
  const [open, setOpen] = useState(!!bookmark[key])
  const [failed, setFailed] = useState(false)
  const controls: PanelControls = {
    open,
    failed,
    toggle(next) {
      bookmark[key] = next
      setFailed(false)
      setOpen(next)
    },
    retry() {
      setFailed(false)
      retry()
    }
  }
  return { controls, setFailed }
}

type Props = Pick<Shared, 's' | 'en' | 'send' | 'open'> & {
  library: () => void
  bookmark: ReportBookmark
  visitHistory?: (input: HistoryDrill) => void
}
function Artwork({ year }: { year: string }) {
  const jacket = useRef<HTMLCanvasElement>(null)
  const vinyl = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const c = jacket.current!.getContext('2d')!
    const disc = vinyl.current!.getContext('2d')!
    disc.reset()
    c.setTransform(3, 0, 0, 3, 0, 0)
    c.clearRect(0, 0, 500, 330)
    sleeve(c, year, disc)
    const { e, f } = disc.getTransform()
    disc.canvas.style.transformOrigin = `${100 * e / disc.canvas.width}% ${100 * f / disc.canvas.height}%`
  }, [year])
  return (
    <div className="annual-artwork" aria-hidden="true">
      <canvas ref={vinyl} className="annual-vinyl" width={1500} height={990} />
      <canvas ref={jacket} className="annual-jacket" width={1500} height={990} />
    </div>
  )
}

export function AnnualReport(props: Props & { back?: () => void }) {
  const { s, en } = props
  const { reduce } = useMotion(s.prefs)
  const { bookmark } = props
  const page = useRef<HTMLDivElement>(null)
  useDisclosureViewport(page, 'annual')
  const [selection, limit] = useState(bookmark.fullReport ? undefined : bookmark.selection)
  const [retry, reload] = useState(0)
  const refresh = () => reload(n => n + 1)
  const { controls, setFailed: setPlayError } = useReportPanel(bookmark, 'plays', refresh)
  const { controls: libraryControls, setFailed: setLibraryError } = useReportPanel(bookmark, 'catalog', refresh)
  const inspect = controls.open
  const catalog = libraryControls.open
  const [query, change] = useState<Query>(() => bookmark.query ?? { kind: s.prefs.reportInitialPeriod, day: localDay() })
  function choose(q: Query) {
    controls.toggle(false)
    libraryControls.toggle(false)
    changeReportRange(bookmark, q)
    change(q)
  }
  const key = JSON.stringify(query)
  const [report, update] = useState<ListeningReport>()
  const [error, failed] = useState(false)
  const [info, show] = useState(!!bookmark.info)
  const [story, present] = useState<{ data: ListeningReport; studio: boolean }>()
  const enabled = recordHistory(s) && s.prefs.historyReports
  const tracks = catalog && s.tracks
  const lists = catalog && s.lists
  const t = (zh: string, eng: string) => (en ? eng : zh)
  useEffect(() => {
    let live = true
    let latest = 0
    const read = async () => {
      const request = ++latest
      const current = () => live && request === latest
      try {
        const load = (details: boolean, includeLibrary: boolean) =>
          api.listeningReport(query, selection?.scope, details, includeLibrary)
        const data = await readReport(load, inspect, current, catalog)
        if (!current() || !data) return
        setPlayError(inspect && !data.plays)
        setLibraryError(catalog && !data.library)
        update(selection ? { ...data, scoped: true } : data)
        failed(false)
      } catch {
        if (current()) failed(true)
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
  }, [query, selection, inspect, catalog, tracks, lists, retry, enabled, s.session, s.playing,
    s.history.length, s.historyRevision, s.prefs.historySkip])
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
    if (!bookmark.anchor) {
      // 每次访问仅展开一次，切换周期或统计更新时替换内容，不重播入场。
      enterArtwork(el.querySelector('.annual-artwork'))
      return
    }
    const fallback = bookmark.anchor.startsWith('plays:')
      ? '[data-visit=plays]'
      : bookmark.anchor.startsWith('week:')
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
    <ListViewport en={en}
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
        <MenuButton title={t('报告默认周期', 'Default report period')}
          hint={t('报告默认周期 · 下次打开时生效', 'Default period for the next report')}
          content={(['week', 'month', 'quarter', 'year'] as const).map((period, i) =>
            <Choice key={period} icon={CalendarDays} active={s.prefs.reportInitialPeriod === period}
              click={() => props.send({ type: 'settings', patch: { reportInitialPeriod: period } })}>
              {en ? ['This week', 'This month', 'This quarter', 'This year'][i] : ['本周', '本月', '本季度', '本年'][i]}
            </Choice>)}>
          <CalendarDays size={17} />
        </MenuButton>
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
            {t(
              ' 等进度对比只取两期起点后相同数量的完整日。跨月常听按有记录的年月去重，首尾月只算范围内的日期。首次记录后七天内再听仅统计观察期已结束的本机记录。播放明细统计只使用保留明细中计入报告的时长。',
              ' Same-day comparisons use equal numbers of completed dates from each period’s start. Months heard counts distinct calendar months within the range. Seven-day follow-up uses only completed windows in full reports. Playback insights use credited time in retained plays.'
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
          autoAdvance={s.prefs.annualAutoAdvance}
          send={props.send}
          report={story.data}
          studio={story.studio}
          en={en}
          reduce={reduce}
          close={() => present(undefined)}
        />
      )}
      {error ? (
        <button className="pill" onClick={refresh}>
          <RotateCw size={15} aria-hidden="true" />
          {t('无法读取报告，重试', 'Could not load. Retry')}
        </button>
      ) : ready && report ? (
        <Edition key={key} {...props} controls={controls} libraryControls={libraryControls} visitHistory={visit} report={report} begin={() => begin(false)} />
      ) : (
        <p role="status"><BusyIcon />{t('正在整理记录…', 'Loading…')}</p>
      )}
    </ListViewport>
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
  controls,
  libraryControls,
  report: r,
  begin
}: Props & { report: ListeningReport; controls: PanelControls; libraryControls: PanelControls; begin: () => void }) {
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const periodName = periodTitle(r, en)
  const isDay = r.daily.length === 1
  const [n, unit] = amount(r.ms, en)
  const playable = (id: string) => canAttemptPlayback(s.tracks[id]) && !s.tracks[id].missing
  const patterns = r.insights?.patterns
  const playTracks = (ids: string[], index?: number) =>
    send({ type: 'play', ids, ...(index !== undefined && {index}), origin: t('听歌报告', 'Listening report') })
  const actions = { playable, playOne: (id: string) => playTracks([id]), en, visitHistory }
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
                <span>{spanLabel(r.range)}</span>
                {!isDay && (
                  <>
                    <span>{t('听歌日均', 'Active day avg.')} {h?.avg}</span>
                    {patterns?.medianMs !== undefined && (
                      <span className="annual-median" data-tip={t('只统计有记录的日期，取时长的中位数','Median time on days with listening activity')}>
                        {t('中位数 ', 'Median ')}{timeLabel(patterns.medianMs, en)}
                      </span>
                    )}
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
            <ReportTrends report={r} bookmark={bookmark} highlights={h} {...actions} />
            <ReportRankings report={r} bookmark={bookmark} actions={actions}
              coverOf={id => s.tracks[id]?.cover} playTracks={playTracks} />
          </div>
          <LibraryBreakdown
            library={r.library}
            total={r.ms}
            bookmark={bookmark}
            controls={libraryControls}
            en={en}
          />
          <PlaybackBreakdown
            report={r}
            lists={s.lists}
            bookmark={bookmark}
            controls={controls}
            en={en}
            visit={visitHistory}
          />
        </>
      ) : null}
    </div>
  )
}
