import { moveSeat, seatResponse } from '../../../../shared/listening'
import type { Prefs } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { ChoiceSetting, SettingExplanation } from '../settings/SettingExplanation'
import { Reveal } from '../../ui/Disclosure'
import './seatMap.css'

export function SeatMap({ p, en, set }: Pick<Shared, 'en' | 'set'> & { p: Prefs }) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const seat = seatResponse(p.seatMode, p.seatPosition)
  const options = [
    ['off', tr('关闭', 'Off')],
    ['headphones', tr('耳机', 'Headphones')],
    ['speakers', tr('音箱', 'Speakers')]
  ] as const
  function label(position: number) {
    const side = (
      en ? ['Left', 'Mid left', 'Centre', 'Mid right', 'Right'] : ['左侧', '偏左', '居中', '偏右', '右侧']
    )[position % 5]
    const row = Math.floor(position / 5)
    return (en ? ['Front', 'Middle', 'Rear'] : ['前排', '中排', '后排'])[row] + ' · ' + side
  }
  const readings = (gain: number, delay: number) =>
    (delay * 1000).toFixed(2) + ' ms  ' + (20 * Math.log10(gain)).toFixed(1) + ' dB'
  return (
    <>
      <ChoiceSetting
        pref="seatMode"
        title={tr('监听方式', 'Monitor')}
        en={en}
        options={options}
        value={p.seatMode}
        change={(seatMode) => set({ seatMode })}
      />
      <Reveal>
        {seat && (
          <div className="seat-field">
            <SettingExplanation pref="seatPosition" en={en} title={label(p.seatPosition)} />
            <div className="seat-stage">{tr('舞台', 'Stage')}</div>
            <div className="seat-grid" role="group" aria-label={tr('选择座位', 'Choose a seat')}>
              {Array.from({ length: 15 }, (_, i) => (
                <button
                  key={i}
                  aria-label={label(i)}
                  data-tip={label(i)}
                  aria-pressed={p.seatPosition === i}
                  tabIndex={p.seatPosition === i ? 0 : -1}
                  onClick={() => set({ seatPosition: i })}
                  onKeyDown={(e) => {
                    const next = moveSeat(i, e.key, e.ctrlKey || e.metaKey)
                    if (next == null) return
                    e.stopPropagation()
                    e.preventDefault()
                    if (next === i) return
                    const target = e.currentTarget.parentElement?.children.item(next)
                    if (target instanceof HTMLButtonElement) {
                      target.focus()
                      set({ seatPosition: next })
                    }
                  }}
                >
                  {String.fromCharCode(65 + Math.floor(i / 5)) + ((i % 5) + 1)}
                </button>
              ))}
            </div>
            <p role="status" className="seat-meters">
              {!p.effectsOn ? (
                tr('音效已旁路，座位选择已保留。', 'Effects bypassed. Your seat is saved.')
              ) : p.mono ? (
                tr('单声道已开启，听音位置暂停生效。', 'Listening position is paused in mono.')
              ) : (
                <>
                  <span>L　{readings(seat.leftGain, seat.leftDelay)}</span>
                  <span>R　{readings(seat.rightGain, seat.rightDelay)}</span>
                  {seat.crossfeed > 0 && <span>{tr('交叉馈送', 'Crossfeed')}　{Number((seat.crossfeed * 100).toFixed(1))}%</span>}
                </>
              )}
            </p>
          </div>
        )}
      </Reveal>
    </>
  )
}
