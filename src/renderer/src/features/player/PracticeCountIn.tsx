import { Timer as ActionTimer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SpinnerField } from '../../ui/Inputs'
import { ChoiceSetting, SettingExplanation } from '../settings/SettingExplanation'
import { ToolHeading } from './ToolHeading'
import type { Shared } from '../../lib/appContract'
import { active } from '../../../../shared/model'
import { practiceMeters } from '../../../../shared/listeningOptions'
import { practiceDefaults } from './playbackToolsModel'

export function PracticeCountIn({ s, en, send }: Pick<Shared, 's' | 'en' | 'send'>) {
  const t = active(s)!
  const [tempo, setTempo] = useState(() => practiceDefaults(t.bpm, s.prefs.practiceDefaultBpm).initial)
  const [beats, setBeats] = useState(s.prefs.practiceDefaultBeats)
  const { valid, next } = practiceDefaults(t.bpm, s.prefs.practiceDefaultBpm, tempo)
  const unchanged = beats === s.prefs.practiceDefaultBeats && next === s.prefs.practiceDefaultBpm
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
        // 挂起或长时间后台停顿后不自动恢复。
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
          disabled={!left && (!s.duration || s.deferred || !!s.error || !valid)}
          onClick={left ? cancel : start}
        >
          <ActionTimer size={15} aria-hidden="true" className="action-symbol" />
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
        <ChoiceSetting
          pref="practiceBeats"
          title={cn('每小节', 'Meter')}
          en={en}
          value={beats}
          disabled={() => !!left}
          options={practiceMeters.map((n) => [n, n + cn(' 拍', ' beats')] as const)}
          change={setBeats}
        />
      </div>
      <div className="media-actions practice-defaults">
        <span aria-live="polite">
          {cn('默认', 'Default')} · {s.prefs.practiceDefaultBeats}{cn(' 拍', ' beats')} · {s.prefs.practiceDefaultBpm} BPM
        </span>
        <button type="button" disabled={!!left || unchanged || next === undefined}
          data-tip={cn('仅缺少歌曲速度时使用默认 BPM', 'Use the default BPM only if track tempo is unavailable')}
          onClick={() => {
            if (next !== undefined && !left)
              send({ type: 'settings', patch: { practiceDefaultBeats: beats, practiceDefaultBpm: next } })
          }}>
          {cn('设为默认', 'Set as default')}
        </button>
      </div>
    </section>
  )
}
