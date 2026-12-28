import type { ListeningReport } from '../../../../core/listening'
import { memo, useRef, useLayoutEffect, useState } from 'react'
import { visualSeries, recordStamp, trendTitle, axisLabel } from './reportLabels'
import { record, timeLabel, highlights, amount } from './annualArt'
import { dayDate } from '../../../../core/listeningRange'
import { DiscoveryChapter } from './ListeningInsights'

export type Data = { report: ListeningReport; en: boolean }
export const label = (i: number) => String(i + 1).padStart(2, '0')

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

export function Chapter({ report: r, en, index }: { index: number } & Data) {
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
