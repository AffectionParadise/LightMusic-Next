import type { PlayBehavior, PlaySample } from '../../../../core/listeningDetails'
import { Reveal } from '../../ui/Disclosure'
import { share } from './ReportPatterns'

type Props = { behavior?: PlayBehavior; count: number; en: boolean }

export function PlayMeasures({ behavior, count, en }: Props) {
  if (!behavior) return null
  const { whole, brief, coverage, restarted } = behavior
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const measure = (heading: string, sample: PlaySample, unit: string, note: string) => (
    <div>
      <strong>{heading}</strong>
      <div className="play-sample">
        <Reveal mode="inline">
          {sample.eligible >= 10 && <b>{share(sample.matched, sample.eligible)}</b>}
        </Reveal>
        <span>
          {sample.eligible
            ? sample.matched + ' / ' + sample.eligible + ' ' + unit
            : t('暂无符合条件的记录', 'No eligible records')}
        </span>
      </div>
      <p>{note}</p>
    </div>
  )
  return (
    <div className="play-measures">
      <div className="play-measure-grid">
        {measure(
          t('覆盖至少九成', 'At least 90% covered'),
          coverage,
          t('条', 'plays'),
          t(
            '按实测覆盖和曲长计算。手动标记听完不影响结果。',
            'Whole plays with measured coverage and duration. Manual completion does not affect coverage.'
          )
        )}
        <Reveal>
          {brief &&
            measure(
              t('短听后切换', 'Changed early'),
              brief,
              t('条', 'plays'),
              t(
                '按当前 ' + brief.seconds + ' 秒阈值重算。曲长超过阈值且从头播放，未满阈值就切换才计入。',
                'Changed before the current ' +
                  brief.seconds +
                  ' s threshold. Only whole plays from the start of longer tracks qualify.'
              )
            )}
        </Reveal>
        {measure(
          t('同曲再次开播', 'Tracks played again'),
          restarted,
          t('首', 'tracks'),
          t(
            '有至少两条明细的曲目，含手动和自动重播。',
            'Tracks with at least two retained plays in range. Includes automatic repeats.'
          )
        )}
      </div>
      <p>
        {t(
          '整条播放 ' +
            whole +
            ' / ' +
            count +
            ' 条，排除进行中、失败、中断、视频和仅部分计入的记录。各项样本不足 10 时仅显示数量。',
          whole +
            ' of ' +
            count +
            ' whole plays. Active, failed, interrupted, video and partly credited plays are excluded. Rates need at least 10 eligible samples each.'
        )}
      </p>
    </div>
  )
}
