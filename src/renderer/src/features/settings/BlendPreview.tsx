import { type State, active } from '../../../../shared/model'
import { mixPlan } from '../../../../core/playbackControl'
import { transitionGains } from '../../../../core/transition'
import { DisclosureLabel } from '../../ui/Disclosure'

export function BlendPreview({ s, en }: { s: State; en: boolean }) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.prefs
  const current = active(s)
  const next = s.next ? s.tracks[s.next] : undefined
  const bpm = s.tools?.notes.measurement?.bpm ?? current?.bpm
  const adaptive = mixPlan(
    { transition: p.transition, speed: p.speed, crossfadeSeconds: p.crossfadeSeconds, adaptiveMix: true },
    bpm,
    next?.bpm
  )
  const { seconds, bars } = p.adaptiveMix ? adaptive : { seconds: p.crossfadeSeconds, bars: 0 }
  const power = p.crossfadeCurve === 'power'
  const curves = Array.from({ length: 41 }, (_, i) => transitionGains(i / 40, power))
  const unavailable =
    current?.video ||
    next?.video ||
    next?.missing ||
    s.tools?.b != null ||
    s.tools?.stopAt != null ||
    s.tools?.notes.speed ||
    s.mePlayback
  return (
    <div className="blend-preview">
      <svg viewBox="0 0 240 52" preserveAspectRatio="none" aria-hidden>
        <path className="blend-grid" d="M0 26H240 M60 2V50 M120 2V50 M180 2V50" />
        {[0, 1].map((n) => (
          <polyline key={n} points={curves.map((pair, i) => i * 6 + ',' + (49 - pair[n] * 46)).join(' ')} />
        ))}
      </svg>
      <div>
        <strong>
          {bars
            ? cn(bars + ' 小节', bars + (bars === 1 ? ' bar' : ' bars'))
            : cn('固定时长', 'Fixed length')}
          {' · '}
          {+seconds.toFixed(2)} s
        </strong>
        <small className="blend-hint">
          {unavailable ? (
            cn('当前播放条件不支持重叠', 'Overlap unavailable for this playback')
          ) : (
            <DisclosureLabel
              expanded={p.adaptiveMix}
              more={cn('曲目过短或缓冲不足时缩短衔接', 'Short tracks or limited buffers reduce the overlap')}
              less={
                adaptive.bars
                  ? Math.round(bpm!) + ' → ' + Math.round(next!.bpm!) + ' BPM'
                  : cn(
                      '缺少节奏数据或时长不足，使用固定时长',
                      'Fixed length when tempo or time is insufficient'
                    )
              }
            />
          )}
        </small>
      </div>
    </div>
  )
}
