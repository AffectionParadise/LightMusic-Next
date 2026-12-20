import { BusyIcon } from '../../ui/BusyIcon'
import { SegmentNav } from '../../ui/SegmentNav'
import { useMotion } from '../../lib/useMotion'
import { useEffect, useRef, useState } from 'react'
import {
  AudioLines,
  MicVocal,
  RotateCw,
  Trash2,
  CircleHelp,
  ArrowLeft,
  Disc3,
  Sparkles,
  Headphones,
  Settings,
  Moon,
  Play,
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

type Props = Pick<Shared, 's' | 'en' | 'send' | 'open'> & { library: () => void }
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
  const [query, choose] = useState<Query>(() => ({ kind: 'year', day: localDay() }))
  const key = JSON.stringify(query)
  const [report, update] = useState<ListeningReport>()
  const [error, failed] = useState(false)
  const [retry, reload] = useState(0)
  const [info, show] = useState(false)
  const [story, present] = useState<{ data: ListeningReport; studio: boolean }>()
  const enabled = s.prefs.historyLimit > 0
  const t = (zh: string, eng: string) => (en ? eng : zh)
  useEffect(() => {
    let live = true
    const read = async () => {
      try {
        const data = await api.listeningReport(query)
        if (!live) return
        update(data)
        failed(false)
      } catch {
        if (live) failed(true)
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
  }, [query, retry, enabled, s.session, s.playing, s.history.length])
  function begin(studio: boolean) {
    if (report?.ms) present({ data: report, studio })
  }
  const ready = report && JSON.stringify(report.query) === key && !error
  return (
    <div className="annual">
      <div className="annual-head">
        {props.back && (
          <button aria-label={t('返回播放历史', 'Back to playback history')}
            data-tip={t('返回播放历史', 'Back to playback history')} onClick={props.back}>
            <ArrowLeft />
          </button>
        )}
        <h1>{t('听歌报告', 'Listening report')}</h1>
        <button
          aria-label={t('统计说明', 'How it works')}
          data-tip={t('统计说明', 'How it works')}
          aria-expanded={info}
          onClick={() => show(!info)}
        >
          <CircleHelp />
        </button>
        <span className="grow" />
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
      <ReportRange query={query} choose={choose} years={report?.years ?? []} en={en} />
      {info && (
        <div className="annual-info">
          {t(
            '按本地日期统计实际收听时长，包含音频节目，排除视频、暂停和跳过的片段。周一为每周起点。听歌日均仅计算有记录的日期。上期取上一完整自然周期，自定义范围则取此前相同天数。曲目按编号去重，歌手按署名归组。首次记录以本机保留的最早日期和时段为准。跨日或跨时段统计同一曲目在至少两天或两个时段出现的情况，时长占比计入这些曲目的全部收听时长。统计保存在本机，清空播放历史或将上限设为 0 会删除全部报告。',
            'Audio and spoken programmes count by local date. Video, pauses and skipped sections are excluded. Weeks start on Monday. Averages use active days. Comparisons use the previous full period or the same number of preceding days for custom dates. Tracks use library IDs and artists use credited names. First recorded means the earliest entry still on this device. Repeat share includes all time spent on tracks heard on multiple days or, for a single day, in multiple time slots. Clearing history or setting its limit to zero erases all local reports.'
          )}
          {report?.hasData ? (
            <button
              onClick={async () => {
                await api.send({ type: 'clearHistory' })
                reload(retry + 1)
              }}
            >
              <Trash2 size={15} aria-hidden="true" className="action-symbol" />
              {t('清空播放历史与报告', 'Clear history and reports')}
            </button>
          ) : null}
        </div>
      )}
      {story && enabled && !!report?.ms && (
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
        <Edition key={key} {...props} report={report} begin={() => begin(false)} />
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
  report: r,
  begin
}: Props & { report: ListeningReport; begin: () => void }) {
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const [artists, tab] = useState(false)
  const [picked, select] = useState<number>()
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
  const ids = r.tracks.map((row) => row.id).filter(playable)
  const lead = focus.lead
  const play = (index: number) => send({ type: 'play', ids, index })
  const disabled = !s.prefs.historyLimit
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
                      '将播放历史上限调至 1 或更高，即可记录新播放的曲目。',
                      'Set the history limit above zero to start recording.'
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
              <button onClick={() => (disabled ? open('settings') : library())}>
                {disabled ? <Settings /> : <Headphones />}
                {disabled ? t('打开设置', 'Open settings') : t('去听歌', 'Open library')}
              </button>
            </>
          )}
        </div>
      </div>
      {r.ms ? (
        <>
          <ListeningInsights report={r} en={en} />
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
                    onClick={() => select(i)}
                  >
                    <span>
                      <i style={{ height: v.ms ? Math.max(4, (100 * v.ms) / max) + '%' : '2px' }} />
                    </span>
                    <small>{tickVisible(i, r.buckets.length) ? axisLabel(r, i, en) : '\u00a0'}</small>
                  </button>
                ))}
              </div>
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
                    onClick={() => send({ type: 'play', ids: [lead.id] })}
                  >
                    <Play />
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
                      <span
                        key={i}
                        data-tip={
                          String(i * 6).padStart(2, '0') +
                          ':00 – ' +
                          String((i + 1) * 6).padStart(2, '0') +
                          ':00'
                        }
                      >
                        {name}
                        <b>{timeLabel(r.periods[i], en)}</b>
                      </span>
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
                  <Calendar report={r} en={en} />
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
                <SegmentNav
                  label={t('收听排行', 'Listening charts')}
                  value={artists ? 'artists' : 'tracks'}
                  options={[
                    ['tracks', t('单曲榜', 'Tracks')],
                    ['artists', t('歌手榜', 'Artists')]
                  ]}
                  icons={[
                    <Disc3 key="tracks" size={15} aria-hidden="true" className="action-symbol" />,
                    <MicVocal key="artists" size={15} aria-hidden="true" className="action-symbol" />
                  ]}
                  onChange={(key) => tab(key === 'artists')}
                />
                {!artists && (
                  <button className="annual-play" disabled={!ids.length} onClick={() => play(0)}>
                    <Play />
                    {t('播放榜单', 'Play top tracks')}
                  </button>
                )}
                {artists && (
                  <span>
                    {r.artistCount} {t('组署名', r.artistCount === 1 ? 'artist' : 'artists')}
                  </span>
                )}
              </div>
              <ol>
                {(artists ? r.artists : r.tracks).map((row, i) => {
                  const track = 'id' in row
                  const index = track ? ids.indexOf(row.id) : -1
                  const title = track ? row.title : row.name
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
                      <span className="annual-length">{timeLabel(row.ms, en)}</span>
                    </>
                  )
                  return (
                    <li key={track ? row.id : row.name}>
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
                    </li>
                  )
                })}
              </ol>
              {artists && !r.artists.length && <p>{t('还没有标注歌手的曲目', 'No artist credits yet')}</p>}
              {r.daily.length >= 7 && h && (
                <section className="report-weekdays">
                  <div className="annual-heading">
                    <h2>{t('星期分布', 'By weekday')}</h2>
                    <span>
                      {t('周末占比', 'Weekend share')} ·{' '}
                      {Math.round((100 * (r.weekdays[0] + r.weekdays[6])) / r.ms)}%
                    </span>
                  </div>
                  <ul>
                    {[1, 2, 3, 4, 5, 6, 0].map((i) => {
                      const n = r.weekdays[i]
                      return (
                        <li key={i} data-peak={n === h.weekdayMs}>
                          <span>
                            {en
                              ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]
                              : '周' + '日一二三四五六'[i]}
                          </span>
                          <i>
                            <b style={{ width: (n / h.weekdayMs) * 100 + '%' }} />
                          </i>
                          <span>{timeLabel(n, en)}</span>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}
