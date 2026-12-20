import { Minus, Plus, RotateCcw } from 'lucide-react'
import { active, type Prefs } from '../../../../shared/model'
import type { Shared } from '../../App'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import { Icon } from '../../ui/Controls'
import { Slider } from '../../ui/Inputs'

type Context = Pick<Shared, 's' | 'send' | 'set'>

// Track speed has priority in the audio engine. Edit the same value from
// the footer and the effects dialog so one never masks the other.
export function speedControl({ s, send, set }: Context) {
  const key = active(s)?.video ? 'videoSpeed' : 'speed'
  const override = s.tools?.notes.speed
  const change = (value: number) =>
    override
      ? send({ type: 'playbackTools', session: s.session, action: 'speed', value })
      : set({ [key]: value })
  return {
    key,
    override,
    value: override || s.prefs[key],
    change,
    resetWith(patch: Partial<Prefs>) {
      if (override) change(1)
      set(override ? patch : { ...patch, [key]: 1 })
    }
  } as const
}

export function ToneControls({ s, en, set, send }: Context & Pick<Shared, 'en'>) {
  const cn = (a: string, b: string) => (en ? b : a)
  const p = s.prefs
  const speed = speedControl({ s, set, send })
  const speedName = speed.override
    ? cn('本曲速度', 'Track speed')
    : speed.key === 'videoSpeed'
      ? cn('视频播放速度', 'Video speed')
      : cn('播放速度', 'Speed')
  const pitchName = cn('变调 · 半音', 'Pitch · semitones')
  const shift = (delta: number) => set({ pitch: Math.max(-12, Math.min(12, p.pitch + delta)) })
  return (
    <section className="tone-card" aria-label={cn('速度与音调', 'Speed and pitch')}>
      <div className="tone-header">
        <b>
          <Icon name="speedPitch" />
          {cn('速度与音调', 'Speed and pitch')}
        </b>
        <button
          type="button"
          className="tone-reset"
          aria-label={cn('原速原调', 'Original speed and pitch')}
          data-tip={cn('原速原调', 'Original speed and pitch')}
          onClick={() => speed.resetWith({ pitch: 0, tape: false })}
        >
          <RotateCcw size={14} aria-hidden />
          {cn('原速原调', 'Reset')}
        </button>
      </div>
      <SettingExplanation pref={speed.key} en={en} title={speedName}>
        <Slider
          label={speedName}
          min={0.5}
          max={speed.override ? 3 : 2}
          step={0.05}
          neutral={1}
          value={speed.value}
          unit="×"
          change={speed.change}
        />
      </SettingExplanation>
      <div className="tone-rates" role="group" aria-label={cn('快捷速度', 'Quick speeds')}>
        {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
          <button key={rate} aria-pressed={speed.value === rate} onClick={() => speed.change(rate)}>
            {rate}×
          </button>
        ))}
      </div>
      <div className="tone-pitch">
        <SettingExplanation
          pref="pitch"
          title={pitchName}
          en={en}
          action={
            <div className="tone-steps">
              <button
                aria-label={cn('降低一个半音', 'Down one semitone')}
                disabled={p.tape || p.pitch <= -12}
                onClick={() => shift(-1)}
              >
                <Minus size={15} />
              </button>
              <button
                aria-label={cn('恢复原调', 'Reset pitch')}
                disabled={p.tape || !p.pitch}
                onClick={() => set({ pitch: 0 })}
              >
                <RotateCcw size={14} />
              </button>
              <button
                aria-label={cn('升高一个半音', 'Up one semitone')}
                disabled={p.tape || p.pitch >= 12}
                onClick={() => shift(1)}
              >
                <Plus size={15} />
              </button>
            </div>
          }
        >
          <Slider
            label={pitchName}
            min={-12}
            max={12}
            step={1}
            neutral={0}
            signed
            disabled={p.tape}
            value={p.pitch}
            change={(pitch) => set({ pitch })}
          />
        </SettingExplanation>
      </div>
      <div className="tone-mode">
        <SettingRow pref="tape" en={en} title={cn('磁带模式', 'Tape mode')}>
          <input type="checkbox" checked={p.tape} onChange={() => set({ tape: !p.tape })} />
        </SettingRow>
        <small>
          {!p.effectsOn
            ? cn('音效已关闭，当前仅调整速度', 'Effects off · Speed only')
            : p.tape
              ? cn('音调跟随速度，保留独立变调值', 'Pitch follows speed · Transpose value retained')
              : cn('变调不影响速度', 'Pitch and speed are independent')}
        </small>
      </div>
    </section>
  )
}
