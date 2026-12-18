import { Timer as ActionTimer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SpinnerField } from '../../ui/Inputs'
import { SettingRow, SettingExplanation } from '../settings/SettingExplanation'
import { ToolHeading } from './ToolHeading'
import type { Shared } from '../../App'
import { active } from '../../../../shared/model'

export function PracticeCountIn({ s, en, send }: Pick<Shared, 's' | 'en' | 'send'>) {
  const t = active(s)!
  const [tempo, setTempo] = useState(String(t.bpm || 100))
  const [beats, setBeats] = useState(4)
  const [left, show] = useState(0)
  const timer = useRef(0)
  const cancel = () => {
    clearTimeout(timer.current)
    show(0)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  function start() {
    const speed = s.tools?.notes.speed || (t.video ? s.prefs.videoSpeed : s.prefs.speed)
    const period = 60000 / (Number(tempo) * speed)
    if (!Number.isFinite(period) || Number(tempo) < 20 || Number(tempo) > 300) return
    const value = s.tools?.a ?? s.time
    const session = s.session
    send({ type: 'playbackTools', action: 'preparePractice', value, session })
    const at = performance.now()
    const tick = () => {
      const elapsed = performance.now() - at
      const done = Math.floor(elapsed / period)
      if (done >= beats) {
        show(0)
        // Do not auto-resume after suspension or a long background stall.
        if (elapsed - beats * period < 500)
          send({ type: 'playbackTools', action: 'beginPractice', value, session })
        return
      }
      show(beats - done)
      timer.current = window.setTimeout(tick, Math.max(8, period * (done + 1) - elapsed))
    }
    tick()
  }
  return (
    <section className="tool-section">
      <ToolHeading pref="practiceStart" title={cn('节拍倒数', 'Count-in')} en={en}>
        <strong role="status">{left || ''}</strong>
        <button
          className="tool-primary"
          disabled={!left && (!s.duration || s.deferred || !!s.error || +tempo < 20 || +tempo > 300)}
          onClick={left ? cancel : start}
        ><ActionTimer size={15} aria-hidden="true" className="action-symbol" />
          {left ? cn('取消倒数', 'Cancel count-in') : cn('倒数一小节后播放', 'Play after count-in')}
        </button>
      </ToolHeading>
      <div className="tool-grid">
        <SettingExplanation
          pref="practiceTempo"
          title="BPM"
          en={en}
          action={
            <SpinnerField
              label="BPM"
              min={20}
              max={300}
              value={tempo}
              disabled={!!left}
              change={setTempo}
            />
          }
        />
        <SettingRow pref="practiceBeats" title={cn('每小节', 'Meter')} en={en}>
          <select value={beats} disabled={!!left} onChange={(e) => setBeats(+e.target.value)}>
            {[2, 3, 4, 6, 8].map((n) => (
              <option key={n} value={n}>
                {n}
                {cn(' 拍', ' beats')}
              </option>
            ))}
          </select>
        </SettingRow>
      </div>
    </section>
  )
}
