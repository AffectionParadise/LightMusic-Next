import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { useState, type ReactNode } from 'react'
import {
  Check,
  Save,
  ArrowRight,
  type LucideIcon,
  SlidersHorizontal,
  AudioWaveform,
  Waves,
  AudioLines,
  Gauge,
  BookMarked,
  Headphones,
  Armchair,
  Speaker
} from 'lucide-react'
import { sound, validCurve } from '../../../../shared/effects'
import { sceneFor, seatDefaults } from '../../../../shared/listening'
import { SeatMap } from './SeatMap'
import { presetSettings } from './presetSettings'
import type { Prefs } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { Icon, type IconName } from '../../ui/Controls'
import { Slider, ClearField, ClearTextArea } from '../../ui/Inputs'
import { SettingExplanation, SettingRow } from '../settings/SettingExplanation'
import { PresetCurve } from './Equalizer'
import type { StudioPage } from './SoundStudio'

type Context = Pick<Shared, 's' | 'en' | 'set' | 'send'>
export function Module({
  icon: Glyph,
  title,
  children,
  reset,
  en
}: {
  icon: LucideIcon | IconName
  title: string
  children: ReactNode
  reset?: () => void
  en?: boolean
}) {
  const label = (en ? 'Reset ' : '重置') + title
  return (
    <section className="fx-module" aria-label={title}>
      <div className="fx-heading">
        {typeof Glyph === 'string' ? <Icon name={Glyph} size={18} /> : <Glyph aria-hidden size={18} />}
        <h3>{title}</h3>
        {reset && (
          <button aria-label={label} data-tip={label} onClick={reset}>
            <Icon name="resetModule" size={16} />
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

export function controls({ s, en, set }: Context) {
  const p = s.prefs
  const tr = (a: string, b: string) => (en ? b : a)
  const range = (
    k: keyof Prefs,
    title: string,
    min: number,
    max: number,
    step = 1,
    unit = '',
    neutral?: number
  ) => (
    <SettingExplanation pref={k} title={title} en={en}>
      <Slider
        label={title}
        min={min}
        max={max}
        step={step}
        value={Number(p[k])}
        unit={unit}
        signed={min < 0 && max > 0}
        neutral={neutral}
        change={(n) => set({ [k]: n })}
      />
    </SettingExplanation>
  )
  const check = (k: keyof Prefs, title: string) => (
    <SettingRow pref={k} title={title} en={en}>
      <input type="checkbox" checked={!!p[k]} onChange={() => set({ [k]: !p[k] })} />
    </SettingRow>
  )
  const reset =
    (...keys: (keyof typeof sound)[]) =>
    () => {
      set(Object.fromEntries(keys.map((k) => [k, sound[k]])))
    }
  return { range, check, tr, p, reset }
}

export function Channels(props: Context) {
  const { range, check, tr, reset, p } = controls(props)
  return (
    <Module title={tr('声道', 'Channels')} icon={Headphones} en={props.en} reset={reset('mono', 'pan')}>
      {range('pan', tr('左右平衡', 'Pan'), -1, 1, 0.01, '', 0)}
      <div className="fx-balance" aria-hidden>
        <span>L</span>
        <span>{tr('居中', 'Center')}</span>
        <span>R</span>
      </div>
      {check('mono', tr('单声道', 'Mono'))}
      <Reveal>
        {p.mono && (
          <p>
            {tr(
              '单声道已启用。关闭单声道后可听到立体声宽度的变化。',
              'Turn off mono to hear stereo width.'
            )}
          </p>
        )}
      </Reveal>
    </Module>
  )
}

type Props = Context & { page: StudioPage; taps: string; write: (v: string) => void; loaded: () => void }
export function Advanced({ page, taps, write, loaded, ...shared }: Props) {
  const { range, check, tr, p, reset } = controls(shared)
  const { s, en, set, send } = shared
  const [name, input] = useState('')
  const values = taps
    .trim()
    .split(/[,，\s]+/)
    .map(Number)
  if (page === 'scenes' || page === 'acoustics') return null
  const valid =
    !!taps.trim() && !/^[,，]|[,，]$|[,，]\s*[,，]/.test(taps.trim()) && validCurve('taps', values)
  if (page === 'equalizer' || page === 'viper') return null
  if (page === 'space')
    return (
      <div className="studio-grid">
        <div className="studio-column">
          <Module title={tr('立体声', 'Stereo')} icon={Speaker} en={en} reset={reset('stereo', 'karaoke')}>
            {range('stereo', tr('立体声拓宽', 'Stereo width'), 0, 100, 1, '%', 0)}
            {range('karaoke', tr('卡拉 OK · 中置消除', 'Karaoke · Center cancellation'), 0, 100, 1, '%', 0)}

          </Module>
          <Module icon="tapeTexture" title={tr('失真与磁带', 'Distortion & tape')} en={en}
            reset={reset('tapeDrive', 'tapeCrush', 'tapeWow', 'tapeNoise')}>
            {range('tapeDrive', tr('驱动', 'Drive'), 0, 100, 1, '%', 0)}
            {range('tapeCrush', tr('位深压碎', 'Bit crush'), 0, 100, 1, '%', 0)}
            {range('tapeWow', tr('磁带抖晃', 'Wow'), 0, 100, 1, '%', 0)}
            {range('tapeNoise', tr('磁带底噪', 'Tape hiss'), 0, 100, 1, '%', 0)}
          </Module>
          <Channels {...shared} />
          <Module title={tr('听音位置', 'Listening position')} icon={Armchair} en={en} reset={() => set(seatDefaults)}>
            <SeatMap p={p} set={set} en={en} />
          </Module>
        </div>
        <div className="studio-column">
          <Module
            title={tr('回声', 'Echo')}
            icon="echoTaps"
            en={en}
            reset={reset('echo', 'echoDelay', 'echoFeedback')}
          >
            {range('echo', tr('回声', 'Echo'), 0, 0.7, 0.01, '', 0)}
            {range('echoDelay', tr('延迟', 'Delay'), 200, 900, 10, ' ms', 300)}
            {range('echoFeedback', tr('回声反馈', 'Echo feedback'), 0, 65, 1, '%', 25)}
          </Module>
          <Module
            title={tr('混响', 'Reverb')}
            icon={Waves}
            en={en}
            reset={reset('reverb', 'room', 'reverbFeedback')}
          >
            {range('reverb', tr('混响', 'Reverb'), 0, 45, 1, '%', 0)}
            {range('room', tr('房间大小', 'Room size'), 18, 95, 1, '', 45)}
            {range('reverbFeedback', tr('混响反馈', 'Reverb feedback'), 0, 65, 1, '%', 36)}
          </Module>
        </div>
      </div>
    )
  if (page === 'dynamics')
    return (
      <div className="studio-grid">
        <div className="studio-column">
          <Module
            title={tr('动态范围', 'Dynamics')}
            icon={Gauge}
            en={en}
            reset={reset('compress', 'threshold', 'ratio', 'limiter')}
          >
            {check('compress', tr('压缩器', 'Compressor'))}
            {range('threshold', tr('压缩阈值', 'Threshold'), -36, -3, 1, ' dB', -18)}
            {range('ratio', tr('压缩比', 'Ratio'), 1, 8, 0.1, ':1', 2.5)}
            {check('limiter', tr('限幅器', 'Limiter'))}
          </Module>
          <Module
            title={tr('响度匹配', 'Loudness')}
            icon={AudioLines}
            en={en}
            reset={reset('replay', 'albumGain', 'smartGain', 'smartTarget')}
          >
            {check('replay', 'ReplayGain')}
            <Reveal>
              {p.replay && check('smartGain', tr('智能平衡', 'Smart balance'))}
            </Reveal>
            <ActionSwitch selected={p.replay && p.smartGain} className="gain-mode">
              {p.replay && p.smartGain
                ? range('smartTarget', tr('响度上限', 'Loudness ceiling'), -23, -10, 1, ' LUFS')
                : check('albumGain', tr('优先专辑增益', 'Prefer album gain'))}
            </ActionSwitch>
          </Module>
        </div>
        <div className="studio-column">
          <Module
            title={tr('频率范围', 'Frequency range')}
            icon="frequencyRange"
            en={en}
            reset={reset('high', 'low')}
          >
            {range('high', tr('高通', 'High pass'), 20, 4000, 10, ' Hz', 20)}
            {range('low', tr('低通', 'Low pass'), 1000, 20000, 100, ' Hz', 20000)}
            <Reveal>
              {p.high >= p.low && (
                <p role="status">
                  {tr(
                    '高通频率已达到或超过低通频率，声音可能明显变小。',
                    'High pass meets or exceeds low pass. Output may be very quiet.'
                  )}
                </p>
              )}
            </Reveal>
          </Module>
          <Module
            title={tr('FIR 滤波器', 'FIR filter')}
            icon={AudioWaveform}
            en={en}
            reset={() => {
              reset('fir', 'taps', 'firLatency')()
              write(sound.taps.join(', '))
            }}
          >
            {check('fir', tr('启用 FIR 滤波', 'Enable FIR filter'))}
            <Reveal>
              {p.fir && (
                <>
                  <Reveal>
                    {p.taps.length>1 && range('firLatency',tr('FIR 延迟补偿','FIR latency compensation'),0,p.taps.length-1,1,tr(' 采样',' samples'),0)}
                  </Reveal>
                  <SettingExplanation pref="taps" title={tr('FIR 系数', 'FIR coefficients')} en={en} />
                  <ClearTextArea
                    className="fx-taps"
                    aria-label={tr('FIR 系数', 'FIR coefficients')}
                    clearLabel={tr('清空 FIR 系数', 'Clear FIR coefficients')}
                    aria-invalid={!valid}
                    rows={3}
                    maxLength={5000}
                    value={taps}
                    change={write}
                  />
                  <Reveal>
                    {!valid && (
                      <p role="alert">
                        {tr(
                          '输入 1 至 257 个介于 −8 和 8 之间的数值。',
                          'Enter 1–257 values between −8 and 8.'
                        )}
                      </p>
                    )}
                  </Reveal>
                  <button className="pill" disabled={!valid} onClick={() => set({ taps: values })}>
                    <Check size={16} />
                    {tr('应用系数', 'Apply taps')} · {values.length}/257
                  </button>
                </>
              )}
            </Reveal>
          </Module>
        </div>
      </div>
    )
  const description = (v: typeof sound) =>
    [
      v.parametric ? tr('参数均衡器', 'Parametric EQ') : tr('十段均衡器', 'Graphic EQ'),
      v.pitch && !v.tape ? tr('变调 ', 'Pitch ') + (v.pitch > 0 ? '+' : '') + v.pitch : '',
      v.mono ? tr('单声道', 'Mono') : '',
      v.seatMode && v.seatMode !== 'off' && !v.mono
        ? (v.seatMode === 'headphones' ? tr('耳机', 'Headphones') : tr('音箱', 'Speakers')) +
          ' ' + String.fromCharCode(65 + Math.floor(v.seatPosition / 5)) + (v.seatPosition % 5 + 1)
        : '',
      v.soundScene && v.soundScene !== 'off'
        ? sceneFor(v.soundScene)[en ? 'en' : 'zh']
        : v.fidelity || v.subBass || v.surround || v.punch ? tr('自定义增强', 'Enhancements') : '',
      v.reverb ? tr('混响 ', 'Reverb ') + v.reverb + '%' : '',
      v.fir ? 'FIR' : '',
      v.viperEnabled ? tr('ViPER 风格', 'ViPER style') : '',
      !v.effectsOn ? tr('已关闭', 'Bypassed') : ''
    ]
      .filter(Boolean)
      .join(' · ')
  return (
    <div className="studio-grid studio-presets">
      <Module title={tr('保存当前音效', 'Save current effects')} icon={Save}>
        <SettingExplanation pref="effectPreset" title={tr('音效预设', 'Effect presets')} en={en} />
        <div className="fx-preview">
          <PresetCurve
            gains={p.parametric ? p.peaks : p.eq}
            centers={p.parametric ? p.centers : undefined}
          />
          {description(p)}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            send({ type: 'saveEffect', id: name.trim() })
            input('')
          }}
        >
          <ClearField
            className="pattern"
            clearLabel={tr('清除预设名称', 'Clear preset name')}
            placeholder={tr('预设名称', 'Preset name')}
            maxLength={40}
            value={name}
            change={input}
          />
          <button className="studio-done" disabled={!name.trim()}>
            <Icon name="presetSave" size={16} />
            {tr('存为预设', 'Save preset')}
          </button>
        </form>
        <p>
          {tr(
            '载入预设会替换场景、均衡、变调等音效。播放速度、切歌淡化、采样率、DDC、设备调音和个人耳纹保持不变。',
            'Presets replace scenes, EQ, pitch and other effects. Speed, track fades, sample rate, DDC, device voicing and personal tuning stay unchanged.'
          )}
        </p>
      </Module>
      <Module title={tr('已保存', 'Saved') + ' · ' + s.presets.length} icon={BookMarked}>
        <Reveal>
          {!s.presets.length && (
            <div className="fx-empty">
              <SlidersHorizontal size={28} />
              {tr('还没有保存的音效', 'No saved effects yet')}
            </div>
          )}
        </Reveal>
        {s.presets.map((x) => (
          <div key={x.name} className="fx-saved">
            <button
              onClick={() => {
                set(presetSettings(x))
                if (!x.eqOnly && validCurve('taps', x.values.taps)) write(x.values.taps.join(', '))
                loaded()
              }}
            >
              <PresetCurve
                gains={x.values.parametric ? x.values.peaks : x.values.eq}
                centers={x.values.parametric ? x.values.centers : undefined}
              />
              <span>
                {x.name}
                <small>{x.eqOnly ? tr('仅均衡器','Equalizer only') : description(x.values)}</small>
              </span>
              <ArrowRight size={16} />
            </button>
            <button
              aria-label={tr('删除音效预设', 'Delete effect preset') + ' · ' + x.name}
              onClick={() => send({ type: 'dropEffect', id: x.name })}
            >
              <Icon name="presetDelete" size={16} />
            </button>
          </div>
        ))}
      </Module>
    </div>
  )
}
