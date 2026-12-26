import type { HistoryDrill } from '../../../../core/historyView'
import type { ListeningPatterns } from '../../../../core/listeningInsights'
import { Icon } from '../../ui/Controls'
import { timeLabel } from './annualArt'
import { spanLabel } from './reportLabels'

export function share(value: number, total: number) {
  const rounded = Math.round((value / total) * 100)
  if (value && !rounded) return '<1%'
  if (value < total && rounded === 100) return '>99%'
  return rounded + '%'
}

type Props = { en: boolean; patterns: ListeningPatterns }

export function EqualProgress({ en, patterns, visit }: Props & { visit?: (drill: HistoryDrill) => void }) {
  const p = patterns.progress
  if (!p) return null
  const { current, previous } = p
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const delta = current.ms - previous.ms
  return (
    <section className="equal-progress">
      <div>
        <strong>{t('等进度对比', 'Same days elapsed')}</strong>
        <span>{t('不含今天', 'Excludes today')}</span>
        {!!previous.ms && (
          <b>
            {delta ? (delta > 0 ? '+' : '−') + share(Math.abs(delta), previous.ms) : t('持平', 'Unchanged')}
          </b>
        )}
      </div>
      {[current, previous].map(({ start, end, ms }, i) => {
        const label = i ? t('上期', 'Previous') : t('本期', 'Current')
        const dates = spanLabel({ start, end })
        const name = t('查看明细', 'View plays') + ' · ' + label + ' · ' + dates
        return (
          <div key={start}>
            <span>
              {label} · {dates}
            </span>
            <strong>{ms ? timeLabel(ms, en) : t('暂无记录', 'No records')}</strong>
            {visit && !!ms && (
              <button
                className="annual-history"
                data-visit={'elapsed-' + i}
                aria-label={name}
                data-tip={name}
                onClick={() => visit({ range: { kind: 'custom', day: start, end }, total: ms })}
              >
                <Icon name="rangeHistory" size={15} />
              </button>
            )}
          </div>
        )
      })}
    </section>
  )
}

export function TrackContinuity({ en, patterns: { overlap, followUp } }: Props) {
  const t = (zh: string, eng: string) => (en ? eng : zh)
  if (!overlap && !followUp) return null
  return (
    <div className="track-continuity">
      {overlap && (
        <p>
          {t('两期曲目重合', 'Tracks in both periods')} <b>{share(overlap.common, overlap.union)}</b>
          <span>
            {t(
              '共听过 ' + overlap.union + ' 首，其中 ' + overlap.common + ' 首两期都有记录',
              overlap.common + ' of ' + overlap.union + ' distinct tracks across both periods'
            )}
          </span>
        </p>
      )}
      {followUp && (
        <p>
          {t('首次记录后 7 天内再听', 'Heard again within 7 days')}{' '}
          <b>{share(followUp.repeated, followUp.eligible)}</b>
          <span>
            {t(
              '可观察满 7 天的 ' +
                followUp.eligible +
                ' 首中有 ' +
                followUp.repeated +
                ' 首再次出现，跨午夜也计入',
              followUp.repeated +
                ' of ' +
                followUp.eligible +
                ' first records with 7 full days of follow-up. Includes plays crossing midnight.'
            )}
          </span>
        </p>
      )}
    </div>
  )
}

export function TopFive({ en, total, ms }: { en: boolean; total: number; ms: number }) {
  return (
    <div className="top-five">
      <div aria-hidden="true">
        <i style={{ width: (ms / total) * 100 + '%' }} />
      </div>
      <div>
        <span>
          {en ? 'Top 5 by time' : '时长前五'} <b>{share(ms, total)}</b> · {timeLabel(ms, en)}
        </span>
        <span>
          {en ? 'Other' : '其他'} {share(total - ms, total)} · {timeLabel(total - ms, en)}
        </span>
      </div>
    </div>
  )
}
