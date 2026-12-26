import type { HistoryDrill } from '../../../../core/historyView'
import type { ListeningReport } from '../../../../core/listening'
import type { DayTrack, ListeningInsightsData } from '../../../../core/listeningInsights'
import { isoDay } from '../../../../core/listeningRange'
import { Icon } from '../../ui/Controls'
import { timeLabel } from './annualArt'

export type InsightActions = {
  en: boolean
  playable: (id: string) => boolean
  playOne: (id: string) => void
  visitHistory?: (input: HistoryDrill) => void
}

export function daysHeard(n: number, en: boolean) {
  return en ? n + (n === 1 ? ' day' : ' days') : n + ' 天'
}

export function InsightTrack({
  track,
  caption,
  anchor,
  drill,
  en,
  playable,
  playOne,
  visitHistory
}: InsightActions & {
  track: DayTrack
  caption: string
  anchor: string
  drill: HistoryDrill
}) {
  const { id, title, artist, ms } = track
  const canPlay = playable(id)
  const name = [title, artist, caption].filter(Boolean).join(' · ')
  const details = (en ? 'View plays' : '查看播放明细') + ' · ' + name
  return (
    <div className="insight-track">
      <button
        className="insight-single"
        onClick={() => playOne(id)}
        disabled={!canPlay}
        aria-label={(en ? 'Play' : '播放') + ' · ' + name}
        data-tip={
          canPlay
            ? name
            : name + ' · ' + (en ? 'No playable version in your library' : '曲库中已无可播放版本')
        }
      >
        <Icon name="playSolid" size={14} />
        <span className="annual-title">
          <b>{title}</b>
          <small>{caption}</small>
        </span>
      </button>
      {visitHistory && (
        <button
          className="annual-history"
          data-visit={anchor + ':' + id}
          aria-label={details}
          data-tip={details}
          onClick={() => visitHistory({ ...drill, track: id, total: ms })}
        >
          <Icon name="rangeHistory" size={16} />
        </button>
      )}
    </div>
  )
}

export function FootprintDetails({
  report,
  data,
  ...actions
}: InsightActions & { report: ListeningReport; data: ListeningInsightsData }) {
  const { en } = actions
  const { groups, hasEarlier } = data
  const scoped = report.scoped
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const first = groups.find((g) => g.kind === 'first')!
  const displayed = scoped
    ? [
        first,
        { kind: 'earlier', count: report.count - first.count, ms: report.ms - first.ms, examples: [] }
      ]
    : groups
  const labels: Record<string, string> = {
    first: scoped ? t('所选内首次记录', 'First recorded in selection') : t('首次记录', 'First recorded'),
    recent: t('相隔 1–29 天', '1–29 days apart'),
    gap: t('相隔至少 30 天', '30+ days apart'),
    earlier: t('所选内此前有记录', 'Earlier in selection')
  }
  return (
    <div className="footprint-details">
      <p>
        {scoped
          ? t(
              '仅在所选播放中查找更早的记录，未选择的日期不用于计算间隔。',
              'Earlier records are checked within the selection only. Gaps are omitted.'
            )
          : !hasEarlier
            ? t('本机保留的记录从这段时间开始。', 'The earliest saved record is in this period.')
            : t(
                '按本期第一次听到这首歌的日期与上次记录的日差分组。每组最多展示 3 首。',
                'Days between the last record before this period and the first one in it. Up to 3 tracks per group.'
              )}
      </p>
      <div className="footprint-groups">
        {displayed.map((group) => (
          <section key={group.kind} data-group={group.kind}>
            <h3>{labels[group.kind]}</h3>
            <p>
              {group.count + t(' 首', group.count === 1 ? ' track' : ' tracks')}
              {group.ms > 0 && ' · ' + timeLabel(group.ms, en)}
            </p>
            {!scoped &&
              group.examples.map((track) => {
                const { firstDay, priorDay } = track
                const caption =
                  priorDay === undefined
                    ? isoDay(firstDay) +
                      ' · ' +
                      t('听过 ', '') +
                      daysHeard(track.days, en) +
                      t('', ' heard')
                    : isoDay(priorDay) +
                      ' → ' +
                      isoDay(firstDay) +
                      ' · ' +
                      t('相隔 ', '') +
                      daysHeard(firstDay - priorDay, en) +
                      t('', ' apart')
                return (
                  <InsightTrack
                    key={track.id}
                    {...actions}
                    anchor="footprint"
                    track={track}
                    caption={caption + ' · ' + timeLabel(track.ms, en)}
                    drill={{ range: report.query }}
                  />
                )
              })}
          </section>
        ))}
      </div>
    </div>
  )
}
