import { useRef, useState } from 'react'
import type { HistoryDrill } from '../../../../core/historyView'
import type { ListeningReport } from '../../../../core/listening'
import type { ListeningDetails, PlayDimension } from '../../../../core/listeningDetails'
import type { State } from '../../../../shared/model'
import { sourceName } from '../history/useHistory'
import { Icon } from '../../ui/Controls'
import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { SegmentNav } from '../../ui/SegmentNav'
import type { ReportBookmark } from './AnnualReport'
import { timeLabel } from './annualArt'
import { share } from './ReportPatterns'

export type PlaybackControls = {
  open: boolean
  toggle: (open: boolean) => void
  failed: boolean
  retry: () => void
}
type Props = {
  report: ListeningReport
  bookmark: ReportBookmark
  en: boolean
  lists: State['lists']
  visit?: (drill: HistoryDrill) => void
}
type Covered = Extract<ListeningDetails, { state: 'covered' }>

export function PlaybackBreakdown({ controls, ...props }: Props & { controls: PlaybackControls }) {
  const { en, report } = props
  const { open, toggle, failed, retry } = controls
  const { plays } = report
  const ref = useRef<HTMLButtonElement>(null)
  const t = (zh: string, eng: string) => (en ? eng : zh)
  return (
    <section
      className="play-breakdown"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open && !e.defaultPrevented) {
          e.stopPropagation()
          toggle(false)
          ref.current?.focus()
        }
      }}
    >
      <div className="insight-heading">
        <h2>{t('播放明细统计', 'Playback insights')}</h2>
        <span>{t('仅使用保留的播放明细', 'Based on retained plays only')}</span>
        <button
          ref={ref}
          className="annual-history play-toggle"
          data-visit="plays"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          <DisclosureLabel
            expanded={open}
            more={t('查看统计', 'Show insights')}
            less={t('收起统计', 'Hide insights')}
          />
        </button>
      </div>
      <Reveal className="play-reveal">
        {open && (
          <div className="play-contents">
            {failed || plays?.state === 'inconsistent' ? (
              <div role="status" className="play-message">
                {failed
                  ? t(
                      '未能读取播放明细，仍可查看汇总。',
                      'Could not load plays. Totals are still available.'
                    )
                  : t(
                      '播放明细与汇总记录不一致，暂时无法统计明细。',
                      'Plays and totals do not match. Playback insights are unavailable.'
                    )}
                <button
                  className="annual-history play-retry"
                  onClick={() => {
                    ref.current?.focus()
                    retry()
                  }}
                >
                  {t('重试', 'Retry')}
                </button>
              </div>
            ) : plays?.state === 'covered' ? (
              <Breakdown {...props} plays={plays} />
            ) : (
              <p role="status">
                {plays?.state === 'totals'
                  ? t(
                      '仅有汇总，无法查看单次播放。明细可能已到期，或来自只保存汇总的早期版本。',
                      'Totals only. Individual plays may have expired or come from an older version that saved only totals.'
                    )
                  : t('正在核对明细…', 'Checking plays…')}
              </p>
            )}
          </div>
        )}
      </Reveal>
    </section>
  )
}

function Breakdown({ report, bookmark, en, lists, visit, plays }: Props & { plays: Covered }) {
  const [view, select] = useState<PlayDimension>(bookmark.playView ?? 'source')
  const { ms, count, sessions, podcastMs, groups } = plays
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const time = (value: number) => (value ? timeLabel(value, en) : t('0 分钟', '0 min'))
  const gap = report.ms - ms
  const notes = {
    source: t(
      '按曲目所属平台统计，实际播放音源可能不同。',
      'Track platforms may differ from the actual streaming source.'
    ),
    origin: t(
      '使用开播时记录的入口名称，可能包含自定义名称。',
      'Entry names were recorded at playback and may be custom labels.'
    ),
    list: t('按歌单编号归组，显示当前名称。', 'Grouped by playlist ID using current names.')
  }
  const drill = (label: string, key: string, fields: Omit<HistoryDrill, 'range'>) =>
    visit && (
      <button
        className="annual-history"
        data-visit={'plays:' + key}
        aria-label={label}
        data-tip={label}
        onClick={() => visit({ range: report.query, ...fields })}
      >
        <Icon name="rangeHistory" size={15} />
      </button>
    )
  const facts = [
    [t('可查播放', 'Available plays'), count + t(' 条', '')],
    [t('收听片段', 'Sessions'), sessions.count + t(' 段', '')],
    [t('范围内最长片段', 'Longest in range'), time(sessions.longestMs)],
    [t('片段中位时长', 'Median session'), time(sessions.medianMs)]
  ]
  return (
    <>
      <div className="play-coverage">
        <strong>
          {t('可查明细覆盖', 'Time with play details')} {time(ms)} / {time(report.ms)}
        </strong>
        <b>{share(ms, report.ms)}</b>
        <span>
          {gap
            ? t('仅汇总 ', 'Totals only ') + time(gap)
            : t('全部计入时长均有明细', 'All credited time has details')}
        </span>
        {visit && (
          <button
            className="annual-history"
            data-visit="plays:sessions"
            onClick={() => visit({ range: report.query, sessions: true, total: report.ms })}
          >
            <Icon name="rangeHistory" size={15} />
            {t('按片段查看', 'View sessions')}
          </button>
        )}
      </div>
      <div className="play-columns">
        <div>
          <dl>
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p>
            {t(
              '间隔超过 30 分钟另起一段。只累计范围内的计入时长，跨午夜的一次播放只算一条。',
              'A gap over 30 minutes starts a new session. Only credited time in range counts. A play across midnight counts once.'
            )}
          </p>
          <div className="play-podcast">
            {t('已标记的节目', 'Tagged episodes')}{' '}
            <strong>
              {time(podcastMs)} · {share(podcastMs, ms)}
            </strong>
            {!!podcastMs &&
              drill(t('查看已标记的节目', 'View tagged episodes'), 'podcast', {
                kind: 'podcast',
                total: podcastMs
              })}
          </div>
          <p>
            {t(
              '占可查时长的比例。未标记的音频中也可能有节目。',
              'Share of time with details. Untagged audio may also include episodes.'
            )}
          </p>
        </div>
        <div className="play-sources">
          <SegmentNav
            en={en}
            label={t('明细分组', 'Group plays by')}
            value={view}
            options={[
              ['source', t('曲目来源', 'Platform')],
              ['origin', t('播放入口', 'Entry')],
              ['list', t('歌单', 'Playlist')]
            ]}
            onChange={(key) => {
              bookmark.playView = key
              select(key)
            }}
          />
          <p>
            {t('按可查时长占比。', 'Share of time with details. ')}
            {notes[view]}
          </p>
          <ul>
            {groups[view].map(({ name, ms: amount, other }) => {
              const label = other
                ? t('其他', 'Other')
                : !name
                  ? t('未标注', 'Unlabelled')
                  : view === 'source'
                    ? sourceName(name, en)
                    : view === 'origin'
                      ? name
                      : lists.find((item) => item.id === name)?.title ||
                        t('歌单已不可用', 'Unavailable playlist')
              const canDrill = name && !other && view !== 'list'
              return (
                <li key={JSON.stringify([view, name, other])}>
                  <div>
                    <span data-tip={label}>{label}</span>
                    <b>
                      {time(amount)} · {share(amount, ms)}
                    </b>
                    {canDrill &&
                      drill(t('查看播放明细', 'View plays') + ' · ' + label, view + ':' + name, {
                        [view]: name,
                        total: amount
                      })}
                  </div>
                  <i aria-hidden="true">
                    <i style={{ width: (amount / ms) * 100 + '%' }} />
                  </i>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </>
  )
}
