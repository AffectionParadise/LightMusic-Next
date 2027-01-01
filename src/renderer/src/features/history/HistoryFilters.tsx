import { SegmentNav } from '../../ui/SegmentNav'
import { repeatIntervals } from '../../../../shared/listeningOptions'
import { ArrowLeftRight, Check, ChevronDown, ArrowDownWideNarrow } from 'lucide-react'
import { defaultHistory, type HistoryFilter, type HistoryIndex } from '../../../../core/historyView'
import { bounds, type Query } from '../../../../core/listeningRange'
import { Reveal } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { iconHint } from '../../ui/Tooltip'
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
  | 'credit'
  | 'weekday'
  | 'listened'
  | 'coverage'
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
  group,
  repeatMinutes,
  changeRepeatMinutes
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
  repeatMinutes: number
  changeRepeatMinutes: (value: number) => void
}) {
  const t = (a: string, b: string) => (en ? b : a)
  const l = labels(en)
  const options = data.options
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
      'weekday',
      t('星期', 'Day of week'),
      [
        ['weekdays', t('周一至周五', 'Weekdays')],
        ['weekend', t('周末', 'Weekend')],
        ...[1, 2, 3, 4, 5, 6, 0].map((id): Choice => [
          String(id),
          en
            ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][id]
            : '星期' + '日一二三四五六'[id]
        ])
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
    [
      'listened',
      t('实听时长', 'Listened'),
      [
        ['30', '≥ 30 ' + t('秒', 'sec')],
        ['60', '≥ 1 ' + t('分钟', 'min')],
        ['180', '≥ 3 ' + t('分钟', 'min')],
        ['600', '≥ 10 ' + t('分钟', 'min')]
      ]
    ],
    [
      'coverage',
      t('听完度', 'Coverage'),
      [
        ['low', '< 30%'],
        ['mid', '30% – < 90%'],
        ['high', '≥ 90%']
      ]
    ],
    [
      'credit',
      t('报告统计', 'Report credit'),
      [
        ['yes', t('已计入', 'Credited')],
        ['no', t('未计入', 'Not credited')]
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
  const sortLabel = sort.find(([key]) => key === f.sort)?.[1]
  return (
    <>
      <div className="hist-tools">
        <div className="hist-dates">
          <SegmentNav en={en}
            label={t('播放日期', 'Playback period')}
            options={dates.map(([name], index) => [String(index), name])}
            value={String(dates.findIndex(([, q]) => JSON.stringify(f.range) === JSON.stringify(q)))}
            onChange={(index) => change({ range: dates[Number(index)][1] })}
          />
        </div>
        <div className="hist-view-tools">
          {f.view !== 'timeline' ? (
            <label className="hist-sort" data-active={f.sort !== 'latest'}>
              <ArrowDownWideNarrow size={16} aria-hidden />
              <span>{sortLabel}</span>
              <ChevronDown size={14} aria-hidden />
              <select
                aria-label={t('排序', 'Sort')}
                data-tip={t('排序', 'Sort') + ' · ' + sortLabel}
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
            <div className="hist-organize" role="group" aria-label={t('时间轴显示方式', 'Timeline display')}>
              <button
                className="hist-grouping"
                aria-pressed={!!f.sessions}
                aria-label={t('按收听片段分组', 'Group by session')}
                aria-description={f.sessions
                  ? t('当前按收听片段分组，间隔超过 30 分钟另起一组', 'A gap over 30 minutes starts a new session')
                  : t('当前按日期分组', 'Currently grouped by day')}
                onClick={() => change({ sessions: !f.sessions })}
                data-tip={
                  f.sessions
                    ? t('当前按收听片段分组，点击切换为按日期分组', 'Grouped by session. Switch to grouping by day.')
                    : t('切换为按收听片段分组，间隔超过 30 分钟另起一组', 'Group by session. A gap over 30 minutes starts a new session.')
                }
              >
                <Icon name={f.sessions ? 'historySessions' : 'historyDays'} size={16} />
                <span>{f.sessions ? t('按片段', 'By session') : t('按日期', 'By day')}</span>
                <ArrowLeftRight size={14} aria-hidden />
              </button>
              <button
                className="hist-merge"
                aria-label={t('合并连播', 'Group repeats')}
                aria-pressed={gather}
                onClick={group}
                data-tip={gather
                  ? t('逐条显示连续播放的同一首歌', 'Show each consecutive play of the same track')
                  : t('将同一首歌的连续播放记录合并显示', 'Group consecutive plays of the same track')}
              >
                <Icon name="historyMerge" size={16} />
                <span className="hist-merge-label">{t('合并连播', 'Group repeats')}</span>
                <span className="hist-merge-check" aria-hidden><Check /></span>
              </button>
            </div>
          )}
          <button
            aria-expanded={expanded}
            aria-controls={expanded ? 'hist-options' : undefined}
            onClick={toggle}
            className="hist-filter-button"
            data-active={!!chips.length}
            aria-label={t('筛选', 'Filters')}
            aria-description={chips.length ? t('已应用条件 ', 'Active filters ') + chips.length : undefined}
            data-tip={expanded ? t('收起筛选条件', 'Hide filters') : t('展开筛选条件', 'Show filters')}
          >
            <Icon name="filterHistory" size={16} />
            <span className="hist-filter-label">{t('筛选', 'Filters')}</span>
            <Reveal mode="inline">
              {!!chips.length && <span className="hist-filter-count">{chips.length}</span>}
            </Reveal>
            <ChevronDown size={14} aria-hidden />
          </button>
        </div>
      </div>
      <Reveal>
        {expanded && (
          <div className="hist-options" id="hist-options">
            <ReportRange en={en} years={data.years} query={f.range} choose={(range) => change({ range })} />
            <div className="hist-quick" role="group" aria-label={t('快速筛选', 'Quick filters')}>
              {(
                [
                  ['favorite', 'liked', t('已收藏', 'Favorites')],
                  ['status', 'partial', t('未听完', 'Partial')],
                  ['access', 'ready', t('可播放', 'Available')],
                  ['frequency', '2', t('多次收听', 'Repeats')],
                  ['credit', 'no', t('未计入报告', 'Not credited')]
                ] as const
              ).map(([field, value, title]) => (
                <button
                  key={field}
                  aria-pressed={f[field] === value}
                  onClick={() => change({ [field]: f[field] === value ? undefined : value })}
                >
                  <Reveal mode="inline">{f[field] === value && <Check size={13} />}</Reveal>
                  {title}
                </button>
              ))}
            </div>
            <div className="hist-fields">
              {f.view === 'timeline' && (
                <label data-tip={gather
                  ? t('只合并相邻的同曲记录，不影响收听片段与统计', 'Group consecutive repeats without changing sessions or totals')
                  : t('开启合并连播后可调整间隔', 'Enable Group repeats to set the interval')}>
                  <span>{t('连播', 'Gap')} · {repeatMinutes}{t(' 分钟', ' min')}</span>
                  <ChevronDown size={14} />
                  <select aria-label={t('合并连播间隔', 'Repeat grouping interval')}
                    value={repeatMinutes} disabled={!gather} onChange={e => changeRepeatMinutes(+e.target.value)}>
                    {repeatIntervals.map(n => <option key={n} value={n}>{n}{t(' 分钟', ' min')}</option>)}
                  </select>
                </label>
              )}
              {fields.map(([key, label, choices]) => (
                <label key={key} data-active={!!f[key]} data-tip={chips.find(([field]) => field === key)?.[1] ?? label}>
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
      <Reveal>
        {!!chips.length && (
          <div className="hist-chips">
            {chips.map(([key, title]) => (
              <button
                key={key}
                {...iconHint(t('移除筛选', 'Remove filter') + ' · ' + title)}
                onClick={() => change({ [key]: key === 'range' ? { kind: 'all' } : undefined })}
              >
                <span>{title}</span>
                <Icon name="removeFilter" size={12} />
              </button>
            ))}
            <button onClick={() => change({ ...defaultHistory(), view: f.view }, true)}>
              <Icon name="clearFilters" size={15} />
              {t('清除筛选', 'Reset filters')}
            </button>
          </div>
        )}
      </Reveal>
    </>
  )
}
