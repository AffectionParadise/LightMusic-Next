import { useMemo } from 'react'
import { SlidersHorizontal, X, ChevronDown, ArrowDownWideNarrow } from 'lucide-react'
import { defaultHistory, type HistoryFilter, type HistoryIndex } from '../../../../core/historyView'
import { bounds, type Query } from '../../../../core/listeningRange'
import { Reveal } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { segmentLabel } from '../annual/reportLabels'
import { ReportRange } from '../annual/ReportRange'
import { spanLabel } from '../annual/reportLabels'
import { sourceName } from './useHistory'

export function labels(en: boolean) {
  const t = (a: string, b: string) => (en ? b : a)
  return {
    active: t('播放中', 'Playing'),
    complete: t('已听完', 'Completed'),
    partial: t('未听完', 'Partial'),
    skipped: t('快速跳过', 'Skipped'),
    interrupted: t('中断', 'Interrupted'),
    early: t('早期记录', 'Earlier records'),
    session: t('最近一次收听', 'Latest session'),
    year: t('往年今日', 'On this day'),
    again: t('久未重听', 'Rediscover'),
    recent: t('最近播放', 'Recent'),
    timeline: t('时间轴', 'Timeline'),
    resume: t('继续收听', 'Continue')
  }
}
export type FilterChange = (patch: Partial<HistoryFilter>, clear?: boolean) => void
type Field =
  | 'access'
  | 'favorite'
  | 'status'
  | 'source'
  | 'period'
  | 'quality'
  | 'duration'
  | 'frequency'
  | 'origin'
  | 'kind'
type Choice = [string, string]
export function HistoryFilters({
  en,
  data,
  f,
  change,
  today,
  expanded,
  toggle,
  track,
  gather,
  group
}: {
  en: boolean
  data: HistoryIndex
  f: HistoryFilter
  change: FilterChange
  today: number
  expanded: boolean
  toggle: () => void
  track?: string
  gather: boolean
  group: () => void
}) {
  const t = (a: string, b: string) => (en ? b : a)
  const l = labels(en)
  const options = useMemo(() => {
    const all = [...data.timeline, ...data.resume]
    const unique = (values: (string | undefined)[]) =>
      [...new Set(values.filter((v): v is string => !!v))].sort()
    return {
      source: unique(all.map((e) => e.source || 'local')),
      origin: unique(all.map((e) => e.origin)),
      quality: unique(all.map((e) => e.quality))
    }
  }, [data])
  const fields: [Field, string, Choice[]][] = [
    ['source', t('平台', 'Platform'), options.source.map((v) => [v, sourceName(v, en)])],
    ['origin', t('播放来源', 'Played from'), options.origin.map((v) => [v, v])],
    [
      'kind',
      t('类型', 'Type'),
      [
        ['audio', t('音乐', 'Music')],
        ['podcast', t('节目', 'Programme')],
        ['video', t('视频', 'Video')]
      ]
    ],
    [
      'status',
      t('状态', 'Status'),
      (['complete', 'partial', 'skipped', 'interrupted', 'active', 'early'] as const).map((v) => [v, l[v]])
    ],
    [
      'access',
      t('可用性', 'Availability'),
      [
        ['ready', t('可播放', 'Available')],
        ['missing', t('不可用', 'Unavailable')]
      ]
    ],
    [
      'favorite',
      t('收藏状态', 'Favorite status'),
      [
        ['liked', t('已收藏', 'Favorites')],
        ['unliked', t('未收藏', 'Not in favorites')]
      ]
    ],
    [
      'period',
      t('时段', 'Time of day'),
      [
        ['0', '00 – 06'],
        ['1', '06 – 12'],
        ['2', '12 – 18'],
        ['3', '18 – 24']
      ]
    ],
    [
      'duration',
      t('曲目长度', 'Length'),
      [
        ['short', '< 5 min'],
        ['mid', '5 – 20 min'],
        ['long', '≥ 20 min']
      ]
    ],
    [
      'frequency',
      t('播放次数', 'Play count'),
      [
        ['once', t('仅一次', 'Once')],
        ['2', '≥ 2'],
        ['5', '≥ 5'],
        ['10', '≥ 10']
      ]
    ],
    ['quality', t('音质', 'Quality'), options.quality.map((v) => [v, v])]
  ]
  const chips: [keyof HistoryFilter, string][] = []
  if (f.reportOnly) chips.push(['reportOnly', t('已计入报告', 'In report')])
  if (f.segment) chips.push(['segment', segmentLabel(f.segment.by, f.segment.label, en)])
  if (f.scope) chips.push(['scope', t('仅所选记录', 'Selection only')])
  if (f.artist) chips.push(['artist', f.artist])
  if (f.track) chips.push(['track', track || t('指定曲目', 'Selected track')])
  if (f.discover) chips.push(['discover', l[f.discover]])
  if (f.range.kind !== 'all') chips.push(['range', spanLabel(bounds(f.range))])
  for (const [key, label, items] of fields)
    if (f[key]) chips.push([key, label + ' · ' + (items.find((a) => a[0] === f[key])?.[1] || f[key])])
  const dates: [string, Query][] = [
    [t('全部', 'All'), { kind: 'all' }],
    [t('今天', 'Today'), { kind: 'day', day: today }],
    [t('昨天', 'Yesterday'), { kind: 'day', day: today - 1 }],
    [t('近 7 天', '7 days'), { kind: 'custom', day: today - 6, end: today }],
    [t('近 30 天', '30 days'), { kind: 'custom', day: today - 29, end: today }],
    [t('本周', 'Week'), { kind: 'week', day: today }],
    [t('本月', 'Month'), { kind: 'month', day: today }]
  ]
  const sort: [HistoryFilter['sort'], string][] = [
    ['latest', t('最近播放', 'Latest')],
    ['count', t('播放次数', 'Most played')],
    ['time', t('总时长', 'Listening time')],
    ['progress', t('进度', 'Progress')]
  ]
  return (
    <>
      <div className="hist-tools">
        <div className="hist-dates">
          {dates.map(([title, q], i) => (
            <button
              key={title}
              className={i >= 5 ? 'hist-extra' : ''}
              aria-pressed={JSON.stringify(f.range) === JSON.stringify(q)}
              onClick={() => change({ range: q })}
            >
              {title}
            </button>
          ))}
        </div>
        <button aria-expanded={expanded} onClick={toggle} className="hist-filter-button">
          <SlidersHorizontal size={15} />
          {t('筛选', 'Filters')}
          {!!chips.length && ' · ' + chips.length}
        </button>
        {f.view !== 'timeline' ? (
          <label className="hist-sort">
            <ArrowDownWideNarrow size={16} />
            <span>{sort.find((v) => v[0] === f.sort)?.[1]}</span>
            <select
              aria-label={t('排序', 'Sort')}
              value={f.sort}
              onChange={(e) => change({ sort: e.target.value as HistoryFilter['sort'] })}
            >
              {sort.map(([key, v]) => (
                <option key={key} value={key}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="hist-organize">
            <button
              aria-pressed={!!f.sessions}
              onClick={() => change({ sessions: !f.sessions })}
              data-tip={
                f.sessions
                  ? t('切换为按日期分组', 'Group by day')
                  : t('间隔超过 30 分钟分为两次收听', 'Separate sessions after 30 minutes')
              }
            >
              <Icon name={f.sessions ? 'historyDays' : 'historySessions'} size={15} />
              {f.sessions ? t('按日期', 'By day') : t('按收听片段', 'By session')}
            </button>
            <button aria-pressed={gather} onClick={group}>
              {t('合并连播', 'Group repeats')}
            </button>
          </div>
        )}
      </div>
      <Reveal>
        {expanded && (
          <div className="hist-options">
            <ReportRange en={en} years={data.years} query={f.range} choose={(range) => change({ range })} />
            <div className="hist-fields">
              {fields.map(([key, label, choices]) => (
                <label key={key} data-active={!!f[key]}>
                  <span>{choices.find((v) => v[0] === f[key])?.[1] || label}</span>
                  <ChevronDown size={14} />
                  <select
                    aria-label={label}
                    value={f[key] || ''}
                    onChange={(e) => change({ [key]: e.target.value || undefined })}
                  >
                    <option value="">
                      {label} · {t('全部', 'All')}
                    </option>
                    {choices.map(([v, name]) => (
                      <option key={v} value={v}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>
        )}
      </Reveal>
      {(!!chips.length || !!f.search) && (
        <div className="hist-chips">
          {chips.map(([key, title]) => (
            <button
              key={key}
              onClick={() => change({ [key]: key === 'range' ? { kind: 'all' } : undefined })}
            >
              <span>{title}</span>
              <X size={12} />
            </button>
          ))}
          <button onClick={() => change({ ...defaultHistory(), view: f.view }, true)}>
            <Icon name="clearFilters" size={15} />
            {t('清除筛选', 'Reset filters')}
          </button>
        </div>
      )}
    </>
  )
}
