import { openModal, closeModal } from '../../ui/modalMotion'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { memo, useLayoutEffect, useRef, useState } from 'react'
import { AudioLines, ArrowLeft, ArrowRight, Check } from 'lucide-react'
import type { ListeningReport } from '../../../../core/listening'
import { api } from '../../audio/audio'
import { enterArtwork, rewindStory, storyPosition } from './annualMotion'
import {
  amount,
  highlights,
  record,
  drawPoster,
  encodePoster,
  timeLabel,
  type PrintStyle
} from './annualArt'
import { dayDate } from '../../../../core/listeningRange'
import { axisLabel, periodTitle, recordStamp, visualSeries, trendTitle } from './reportLabels'
import './story.css'
import { DiscoveryChapter } from './ListeningInsights'

type Data = { report: ListeningReport; en: boolean }
type StoryProps = Data & { reduce: boolean; studio: boolean; close: () => void }
const label = (i: number) => String(i + 1).padStart(2, '0')
const chapterMs = 9000
const last = 5

const Turntable = memo(function Turntable({ report }: Pick<Data, 'report'>) {
  const daily = visualSeries(report),
    year = recordStamp(report)
  const canvas = useRef<HTMLCanvasElement>(null)
  const peak = Math.max(...daily)
  useLayoutEffect(() => {
    const c = canvas.current!.getContext('2d')!
    c.setTransform(3, 0, 0, 3, 450, 450)
    c.clearRect(-150, -150, 300, 300)
    record(c, year)
  }, [year])
  return (
    <div className="story-orbit" aria-hidden="true" data-modal-frame>
      <div className="orbit-rings" data-modal-frame />
      <svg className="orbit-days" viewBox="-168 -168 336 336" data-modal-frame>
        {daily.map((ms, i) => (
          <line
            key={i}
            transform={'rotate(' + (i * 360) / daily.length + ')'}
            x1="0"
            y1="-144"
            x2="0"
            y2={-146 - 19 * Math.sqrt(ms / peak)}
            stroke={ms === peak ? 'var(--hot)' : 'currentColor'}
            strokeWidth={daily.length <= 31 ? 3.5 : 1.1}
            opacity={ms ? 0.24 + 0.62 * Math.sqrt(ms / peak) : 0.2}
          />
        ))}
      </svg>
      <div className="orbit-platter" data-modal-frame>
        <canvas ref={canvas} width={900} height={900} data-modal-frame />
        <div className="orbit-sheen" data-modal-frame />
      </div>
    </div>
  )
})

export const Calendar = memo(function Calendar({
  report: r,
  en,
  onOpen,
  initialCell
}: Data & { onOpen?: (index: number, aggregate: boolean) => void; initialCell?: string }) {
  const values = visualSeries(r)
  const peak = Math.max(...values)
  const [cursor, highlight] = useState(() => Number(initialCell?.replace(/^date-/, '')))
  const current = values[cursor] ? cursor : values.indexOf(peak)
  const compact = values.length <= 31
  const aggregate = values !== r.daily
  const grid = compact && !aggregate && values.length >= 7
  const offset = compact && !grid ? 0 : (dayDate(r.range.start).getUTCDay() + 6) % 7
  const rows = grid ? Math.ceil((offset + values.length) / 7) : compact ? Math.ceil(values.length / 8) : 7
  const cols = grid
    ? 7
    : compact
      ? Math.ceil(values.length / rows)
      : Math.ceil((values.length + offset) / 7)
  const size = compact ? 50 : 10
  const width = cols * size
  const heading = grid ? 24 : 0
  const dates = new Intl.DateTimeFormat(en ? 'en-US' : 'zh-CN', {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC'
  })
  return (
    <svg
      className="year-calendar"
      viewBox={'0 0 ' + width + ' ' + (compact ? rows * size + heading : 89)}
      role={onOpen ? 'group' : 'img'}
      aria-label={aggregate ? trendTitle(r.step, en) : en ? 'Daily listening time' : '每天的听歌时长'}
    >
      {grid &&
        (en ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : Array.from('一二三四五六日')).map(
          (day, i) => (
            <text key={day} x={i * size + 23} y={15} textAnchor="middle" fontSize={12} fill="currentColor">
              {day}
            </text>
          )
        )}
      {values.map((ms, d) => {
        const idx = d + offset
        const x = (compact ? idx % cols : Math.floor(idx / 7)) * size
        const y = (compact ? Math.floor(idx / cols) : idx % 7) * size + heading
        const title = aggregate ? axisLabel(r, d, en, true) : dates.format(dayDate(r.range.start + d))
        const label = title + ' · ' + timeLabel(ms, en)
        return (
          <g
            key={d}
            data-tip={label}
            aria-label={ms && onOpen ? label + (en ? ' · View plays' : ' · 查看明细') : label}
            {...(ms && onOpen
              ? {
                  role: 'button',
                  'data-visit': 'date-' + d,
                  tabIndex: current === d ? 0 : -1,
                  onFocus: () => highlight(d),
                  onClick: () => onOpen(d, aggregate),
                  onKeyDown: (e: React.KeyboardEvent<SVGGElement>) => {
                    const { key } = e
                    if (key === 'Enter' || key === ' ') {
                      e.preventDefault()
                      e.stopPropagation()
                      onOpen(d, aggregate)
                      return
                    }
                    const steps: Record<string, number> = {
                      ArrowRight: compact ? 1 : 7,
                      ArrowLeft: compact ? -1 : -7,
                      ArrowDown: compact ? cols : 1,
                      ArrowUp: compact ? -cols : -1,
                      Home: 1,
                      End: -1
                    }
                    if (!Object.hasOwn(steps, key)) return
                    e.preventDefault()
                    e.stopPropagation()
                    const step = steps[key]
                    let i = key === 'Home' ? 0 : key === 'End' ? values.length - 1 : d + step
                    while (i >= 0 && i < values.length && !values[i]) i += step
                    e.currentTarget.ownerSVGElement
                      ?.querySelector<SVGGElement>('[data-visit="date-' + i + '"]')
                      ?.focus()
                  }
                }
              : {})}
          >
            <rect
              x={x}
              y={y}
              rx={compact ? 6 : 1.8}
              width={size * (compact ? 0.92 : 0.76)}
              height={size * (compact ? 0.92 : 0.76)}
              fill={ms === peak ? 'var(--hot)' : 'currentColor'}
              opacity={
                ms
                  ? compact
                    ? 0.62 + Math.sqrt(ms / peak) * 0.38
                    : 0.28 + Math.sqrt(ms / peak) * 0.72
                  : 0.105
              }
            />
            {compact && (
              <text
                textAnchor="middle"
                x={x + 23}
                y={y + 27}
                fontSize={aggregate ? 10 : 13}
                fontWeight={600}
                fill={ms ? 'var(--calendar-ink)' : 'currentColor'}
              >
                {aggregate ? axisLabel(r, d, en) : dayDate(r.range.start + d).getUTCDate()}
              </text>
            )}
          </g>
        )
      })}
      {!compact &&
        r.daily.map((_, i) => {
          const date = dayDate(r.range.start + i)
          if (date.getUTCDate() !== 1 || i + 8 >= values.length) return null
          return (
            <text key={i} x={Math.floor((i + offset) / 7) * 10} y="84" fontSize="9" fill="currentColor">
              {label(date.getUTCMonth())}
            </text>
          )
        })}
    </svg>
  )
})

function Dial({ report: r, en }: Data) {
  const max = Math.max(...r.periods)
  return (
    <div className="story-dial" aria-hidden="true">
      <svg viewBox="-190 -190 380 380">
        <circle r="145" stroke="currentColor" opacity=".27" fill="none" />
        <circle r="88" stroke="currentColor" opacity=".22" fill="none" />
        {Array.from({ length: 144 }, (_, i) => {
          const v = r.periods[Math.floor(i / 36)] / max
          return (
            <line
              key={i}
              transform={'rotate(' + i * 2.5 + ')'}
              x1="0"
              y1="-98"
              x2="0"
              y2={-(104 + v * 37)}
              stroke={v === 1 ? 'var(--hot)' : 'currentColor'}
              strokeWidth="2.4"
              opacity={v === 1 ? 1 : 0.25 + v * 0.42}
            />
          )
        })}
        {['00', '06', '12', '18'].map((n, i) => (
          <text
            key={n}
            x={[0, 165, 0, -165][i]}
            y={[-161, 5, 170, 5][i]}
            fill="currentColor"
            fontSize="13"
            textAnchor="middle"
          >
            {n}
          </text>
        ))}
      </svg>
      <div>
        <b>{highlights(r, en).share}%</b>
        <span>{en ? 'of listening time' : '收听时长占比'}</span>
      </div>
    </div>
  )
}

function Chapter({ report: r, en, index }: { index: number } & Data) {
  const h = highlights(r, en)
  const [value, unit] = amount(r.ms, en)
  const song = r.tracks[0],
    artist = r.artists[0]
  const t = (zh: string, eng: string) => (en ? eng : zh)
  if (index === 0)
    return (
      <>
        <div className="story-copy">
          <div className="story-kicker">{h.span}</div>
          <h2>{t('音乐相伴', 'Listening time')}</h2>
          <div className="story-figure">
            {value}
            <small>{unit}</small>
          </div>
          <p>
            {t(
              (r.daily.length === 1 ? '这一天' : '在 ' + r.days + ' 个听歌日里') +
                '，你听了 ' +
                r.count +
                ' 首曲目。',
              'You listened to ' +
                r.count +
                (r.count === 1 ? ' track' : ' tracks') +
                ' across ' +
                r.days +
                (r.days === 1 ? ' day.' : ' days.')
            )}
          </p>
          <p>
            {r.daily.length === 1
              ? t('最常在' + h.period + '听歌。', 'Favorite time · ' + h.period)
              : t('平均每个听歌日 ' + h.avg + '。', h.avg + ' on an average listening day.')}
          </p>
        </div>
        <div className="story-graphic">
          <Turntable report={r} />
        </div>
      </>
    )
  if (index === 1 && r.daily.length === 1)
    return (
      <>
        <div className="story-copy">
          <div className="story-kicker">{h.span}</div>
          <h2>{t('一天的节奏', 'Daily rhythm')}</h2>
          <div className="story-figure">
            {r.periods.filter(Boolean).length}
            <small>{t('个活跃时段', 'active periods')}</small>
          </div>
          <p>
            {h.weekday} · {timeLabel(r.ms, en)}
          </p>
        </div>
        <div className="story-graphic story-ranks">
          {r.periods.map((ms, i) => (
            <div key={i}>
              <i>{label(i)}</i>
              <span>
                <b>{axisLabel(r, i, en, true)}</b>
                <small>{r.buckets[i].lead?.title}</small>
              </span>
              <small>{timeLabel(ms, en)}</small>
            </div>
          ))}
        </div>
      </>
    )
  if (index === 1)
    return (
      <>
        <div className="story-copy">
          <div className="story-kicker">{t('听得最久的一天', 'Your longest listening day')}</div>
          <h2>{h.day}</h2>
          <div className="story-figure">
            {amount(h.best, en)[0]}
            <small>{amount(h.best, en)[1]}</small>
          </div>
          <p>
            {t(
              '最长连续听歌 ' + r.streak + ' 天。',
              'Your longest streak was ' + r.streak + (r.streak === 1 ? ' day.' : ' days.')
            )}
          </p>
          <p>{h.streak}</p>
        </div>
        <div className="story-graphic story-grid">
          <div>
            <span>
              {r.daily.length > 366 ? trendTitle(r.step, en) : t('听歌日历', 'Listening calendar')}
            </span>
            <b>
              {r.days} {t('天', r.days === 1 ? 'day' : 'days')}
            </b>
          </div>
          <Calendar report={r} en={en} />
          <small>
            {t(
              r.daily.length > 366
                ? '每格对应一个统计周期，金色标出峰值。'
                : '每格代表一天，越亮听得越久。金色标出峰值。',
              'Brighter tiles mean more time. Gold marks the peak.'
            )}
          </small>
        </div>
      </>
    )
  if (index === 3) return <DiscoveryChapter report={r} en={en} />
  if (index === 2)
    return (
      <>
        <div className="story-copy">
          <div className="story-kicker">{t('最常听歌的时段', 'Your favorite time of day')}</div>
          <h2>{h.period}</h2>
          <div className="story-figure story-hour">
            {String(h.when * 6).padStart(2, '0')}:00 – {String((h.when + 1) * 6).padStart(2, '0')}:00
          </div>
          <p>
            {t(
              '这六小时里，累计听了 ' + timeLabel(r.periods[h.when], en) + '。',
              timeLabel(r.periods[h.when], en) + ' in this six-hour window.'
            )}
          </p>
          <p>
            {t(
              r.daily.length === 1
                ? '最常听《' + r.tracks[0].title + '》。'
                : '一周之中，' + h.weekday + '听得最久，累计 ' + timeLabel(h.weekdayMs, en) + '。',
              r.daily.length === 1
                ? 'Top track · ' + r.tracks[0].title
                : h.weekday + ' led the week with ' + timeLabel(h.weekdayMs, en) + '.'
            )}
          </p>
        </div>
        <div className="story-graphic">
          <Dial report={r} en={en} />
        </div>
      </>
    )
  return (
    <>
      <div className="story-copy">
        <div className="story-kicker">{t('最常听的歌', 'Your top track')}</div>
        <h2 className="story-song" data-tip={song.title}>
          {song.title}
        </h2>
        <div className="story-by">{song.artist}</div>
        <p>
          {t(
            '累计收听 ' + timeLabel(song.ms, en) + '，占总时长的 ' + h.songShare + '。',
            timeLabel(song.ms, en) + ' with this track, ' + h.songShare + ' of your listening time.'
          )}
        </p>
        {artist && (
          <p className="story-favorite">
            {t('听得最多的歌手', 'Your top artist')}
            <b>{artist.name}</b>
            {artist.count} {t('首', artist.count === 1 ? 'track' : 'tracks')} · {timeLabel(artist.ms, en)}
          </p>
        )}
      </div>
      <div className="story-graphic story-ranks">
        <div className="story-kicker">{t('常听曲目', 'On repeat')}</div>
        {r.tracks.slice(0, 5).map((song, i) => (
          <div key={song.id}>
            <i>{label(i)}</i>
            <span>
              <b>{song.title}</b>
              <small>{song.artist}</small>
            </span>
            <small>{timeLabel(song.ms, en)}</small>
          </div>
        ))}
      </div>
    </>
  )
}

type Print = { style: PrintStyle; hide: boolean }
function Studio({
  report: r,
  en,
  options,
  update
}: Data & { options: Print; update: (print: Print) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { style, hide } = options
  const [saving, busy] = useState(false)
  const [message, note] = useState('')
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const styles: [PrintStyle, string][] = [
    ['orbit', t('落日星环', 'Orbit')],
    ['aurora', t('极光之夜', 'Aurora')],
    ['sea', t('暮色海岸', 'Dusk')],
    ['vinyl', t('深海黑胶', 'Vinyl')],
    ['paper', t('日光纸笺', 'Sunlight')]
  ]
  useLayoutEffect(() => {
    drawPoster(ref.current!, r, en, style, hide)
    note('')
  }, [r, en, style, hide])
  async function save() {
    if (!ref.current || saving) return
    busy(true)
    note('')
    try {
      const ok = await api.saveListeningPoster(r.range, await encodePoster(ref.current))
      if (ok) note(t('海报已保存', 'Poster saved'))
    } catch {
      note(t('无法写入，请更换保存位置', 'Could not save. Choose another folder.'))
    } finally {
      busy(false)
    }
  }
  return (
    <>
      <div className="story-copy story-editor">
        <div className="story-kicker">1200 × 1600　/　PNG</div>
        <h2>{t('留住这一刻', 'Keep this moment')}</h2>
        <p>
          {style === 'orbit'
            ? t(
                '星环上的光点随收听时长变化，最亮的白点标出高峰。',
                'Each dot reflects listening time. White marks the peak.'
              )
            : style === 'aurora'
              ? t('极光的起伏，来自这段时间的收听曲线。', 'Your listening time shapes the northern lights.')
              : style === 'vinyl'
                ? t('唱片留住记忆，音柱记录收听时长。', 'A vinyl print with your listening timeline.')
                : t('听歌时长，勾勒出山峦的轮廓。', 'Your listening time shapes the mountain ridge.')}
        </p>
        <div className="story-styles" role="group" aria-label={t('海报样式', 'Poster style')}>
          {styles.map(([key, name]) => (
            <button
              key={key}
              data-print={key}
              aria-pressed={key === style}
              disabled={saving}
              onClick={() => update({ ...options, style: key })}
            >
              <i>{key === style && <Check />}</i>
              {name}
            </button>
          ))}
        </div>
        <label>
          <input
            type="checkbox"
            checked={hide}
            disabled={saving}
            onChange={(e) => update({ ...options, hide: e.target.checked })}
          />
          {t('隐藏曲名和歌手', 'Hide track and artist')}
        </label>
        <button className="story-save" aria-disabled={saving} aria-busy={saving} onClick={save}>
          {saving ? <BusyIcon inline={false} /> : <Icon name="reportPoster" />}
          {saving ? t('正在生成…', 'Saving…') : t('保存海报', 'Save poster')}
        </button>
        <div className="annual-notice" role="status">
          {message}
        </div>
      </div>
      <div className="story-graphic story-print">
        <canvas key={style} ref={ref} data-modal-frame aria-label={t('导出预览', 'Poster preview')} />
      </div>
    </>
  )
}

export function AnnualStory({ report, en, studio, reduce, close }: StoryProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [options, update] = useState<Print>({ style: 'orbit', hide: false })
  const [page, setPage] = useState(studio ? last : 0)
  const [destination, request] = useState({ index: page, replay: false })
  const viewport = useRef<HTMLDivElement>(null)
  const resume = useRef<ReturnType<typeof storyPosition>>(undefined)
  const [back, setBack] = useState<boolean>()
  const [paused, pause] = useState(studio)
  const [hidden, hide] = useState(document.hidden)
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const titles = en
    ? ['Intro', report.daily.length === 1 ? 'Day' : 'Calendar', 'Rhythm', 'Patterns', 'Tracks', 'Poster']
    : ['序章', report.daily.length === 1 ? '节奏' : '日历', '时段', '足迹', '单曲', '海报']
  const still = reduce
  const turning = destination.index !== page
  const running = !paused && !hidden && !still && !turning && page < last
  function select(target: number, replay = false) {
    request({ index: target, replay })
  }
  const next = () => request(({ index }) => ({ index: Math.min(last, index + 1), replay: false }))
  const prev = () => request(({ index }) => ({ index: Math.max(0, index - 1), replay: false }))
  useLayoutEffect(() => {
    const el = ref.current!
    const opener = document.activeElement
    resume.current = storyPosition(el)
    openModal(el)
    function visibility() {
      hide(document.hidden)
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      closeModal(el, rewindStory)
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])
  useLayoutEffect(() => {
    if (page === 0 && back === undefined)
      enterArtwork(viewport.current?.querySelector('.story-orbit') ?? null, resume.current)
    resume.current = undefined
  }, [page, back])
  // 退场期间只更新目的章节。反向回到原章时浏览器从当前帧折返，不重挂图表或重置进度。
  useLayoutEffect(() => {
    if (!turning) return
    const pane = viewport.current!
    const leaving = still ? [] : [...pane.children].flatMap(el =>
      el.getAnimations().filter(a => a instanceof CSSTransition && a.transitionProperty === 'opacity')
    )
    let cancelled = false
    function commit() {
      if (cancelled) return
      setBack(destination.replay ? undefined : destination.index < page)
      setPage(destination.index)
    }
    if (leaving.length) void Promise.allSettled(leaving.map(a => a.finished)).then(commit)
    else commit()
    return () => { cancelled = true }
  }, [page, destination, turning, still])
  useLayoutEffect(() => {
    const modal = ref.current!
    if (!modal.contains(document.activeElement)) {
      modal.querySelector<HTMLButtonElement>('[aria-current="step"]')?.focus({ preventScroll: true })
    }
  }, [page, still, turning])
  return (
    <dialog
      ref={ref}
      className="year-story"
      aria-label={t('沉浸回顾', 'Listening story')}
      data-page={page}
      data-back={back}
      data-paused={!running}
      data-still={still}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') {
          e.preventDefault()
          close()
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          next()
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          prev()
        }
        if (e.key === ' ' && !(e.target as HTMLElement).closest('button,input') && !still) {
          e.preventDefault()
          pause(!paused)
        }
      }}
    >
      <div className="story-wash" aria-hidden="true" />
      <div className="story-halo" aria-hidden="true" />
      <svg className="story-current" viewBox="0 0 1200 400" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: 22 }, (_, i) => (
          <path
            key={i}
            d={
              'M-50 ' +
              (140 + i * 6) +
              ' C270 ' +
              (60 - i * 6) +
              ' 360 ' +
              (440 + i * 5) +
              ' 640 ' +
              (225 + i * 2) +
              ' S950 ' +
              (40 + i * 13) +
              ' 1250 ' +
              (190 - i * 6)
            }
          />
        ))}
      </svg>
      <div className="story-top">
        <b>
          <AudioLines /> LIGHTMUSIC <i /> {periodTitle(report, en)}
        </b>
        <span>{t('听歌报告', 'Listening report')}</span>
        <button className="story-close" aria-label={t('关闭回顾', 'Close story')} onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <div
        ref={viewport}
        key={page}
        className="story-viewport"
        data-leaving={turning ? (destination.index < page ? 'back' : 'next') : undefined}
        aria-hidden={turning || undefined}
        inert={turning}
        data-modal-scroll
        data-modal-frame="group"
        tabIndex={-1}
        aria-live="polite"
        aria-atomic="true"
      >
        {page === last ? (
          <Studio report={report} en={en} options={options} update={update} />
        ) : (
          <Chapter index={page} report={report} en={en} />
        )}
      </div>
      <div className="story-nav">
        <div className="story-controls">
          {!still && page !== last && (
            <button
              aria-label={paused ? t('继续回顾', 'Resume story') : t('暂停回顾', 'Pause story')}
              onClick={() => pause(!paused)}
            >
              {paused ? <Icon name="resumeSlides" /> : <Icon name="pauseSlides" />}
            </button>
          )}
          {page === last && (
            <button
              aria-label={t('重新回顾', 'Replay story')}
              onClick={() => {
                select(0, true)
                pause(false)
              }}
            >
              <Icon name="replayStory" />
            </button>
          )}
          <span>
            {label(page)}　/　{label(last)}
          </span>
        </div>
        <div className="story-steps">
          {titles.map((name, i) => (
            <button
              key={name}
              aria-current={i === page ? 'step' : undefined}
              onClick={() => select(i)}
              className={page > i ? 'past' : ''}
            >
              <span>
                <i
                  key={page}
                  style={{ animationDuration: chapterMs + 'ms' }}
                  onAnimationEnd={(e) => {
                    if (e.animationName === 'story-progress' && i === page && running) next()
                  }}
                />
              </span>
              {name}
            </button>
          ))}
        </div>
        <div className="story-controls">
          <button aria-label={t('上一章', 'Previous chapter')} disabled={destination.index === 0} onClick={prev}>
            <ArrowLeft />
          </button>
          <button
            aria-label={page === last ? t('返回报告', 'Back to report') : t('下一章', 'Next chapter')}
            onClick={page === last ? close : next}
          >
            {page === last ? <Check /> : <ArrowRight />}
          </button>
        </div>
      </div>
    </dialog>
  )
}
