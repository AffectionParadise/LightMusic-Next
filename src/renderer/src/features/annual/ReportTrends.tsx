import { useState } from 'react'
import { Moon, Sunrise, Sun, Sunset } from 'lucide-react'
import type { ListeningReport } from '../../../../core/listening'
import { Icon as Glyph } from '../../ui/Controls'
import { timeLabel, type highlights } from './annualArt'
import { Calendar } from './AnnualStory'
import { EqualProgress } from './ReportPatterns'
import { axisLabel, spanLabel, trendTitle, tickVisible } from './reportLabels'
import type { ReportBookmark } from './reportBookmark'
import type { InsightActions } from './InsightTracks'

export function ReportTrends({
  report: r,
  bookmark,
  highlights: h,
  en,
  visitHistory,
  playable,
  playOne
}: InsightActions & {
  report: ListeningReport
  bookmark: ReportBookmark
  highlights: ReturnType<typeof highlights> | null
}) {
  const t = (zh: string, eng: string) => (en ? eng : zh)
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
  const isDay = r.daily.length === 1
  const period = r.periods.indexOf(Math.max(...r.periods))
  const periods = [t('凌晨', 'Night'), t('上午', 'Morning'), t('下午', 'Afternoon'), t('夜晚', 'Evening')]
  const Icon = [Moon, Sunrise, Sun, Sunset][period]
  const lead = focus.lead
  const patterns = r.insights?.patterns
  return (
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
                : (r.ms > r.previous.ms ? '+' : '−') + timeLabel(Math.abs(r.ms - r.previous.ms), en)}
            </strong>
          )}
        </div>
      )}
      {patterns && <EqualProgress en={en} patterns={patterns} visit={visitHistory} />}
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
                onClick={() => visitHistory?.({ range: r.query, period: String(i), total: r.periods[i] })}
                data-tip={
                  String(i * 6).padStart(2, '0') + ':00 – ' + String((i + 1) * 6).padStart(2, '0') + ':00'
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
  )
}
