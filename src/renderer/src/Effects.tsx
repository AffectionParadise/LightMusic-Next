import { useState } from 'react'
import { sound, validCurve } from '../../shared/effects'
import type { Prefs } from '../../shared/model'
import type { Shared } from './App'
import { engine } from './dsp'
import { Slider, ClearField } from './Inputs'
export function Details({ s, en }: Pick<Shared, 's' | 'en'>) {
  const t = s.tracks[s.queue.find((e) => e.key === s.current)?.id || '']
  const label = (x: number | undefined, unit: string) =>
    x ? Math.round(x) + ' ' + unit : en ? 'Unknown' : '未知'
  return (
    <div className="metrics">
      <p>
        {en ? 'Source' : '音源'} · {s.actualSource || t?.source || t?.format || '—'} ·{' '}
        {label(t?.sampleRate, 'Hz')} · {label(t?.bitDepth, 'bit')} · {label(t?.channels, 'ch')} ·{' '}
        {s.actualQuality || label((t?.bitrate || 0) / 1000, 'kbps')}
      </p>
      <p>
        Web Audio · {label(engine.sampleRate, 'Hz')} · {label(1000 * engine.latency, 'ms')} · DSP{' '}
        {engine.state}
      </p>
      {s.outputInfo && (
        <p>
          {en ? 'Negotiated stream' : '协商流格式'} · {s.outputInfo}
        </p>
      )}
      <p>
        {en ? 'Hardware format' : '硬件输出格式'} · {en ? 'Unknown' : '未知'}　
        {s.prefs.output === 'exclusive'
          ? en
            ? 'Exclusive requested'
            : '请求独占'
          : en
            ? 'Shared'
            : '共享输出'}
        　ReplayGain · {t?.replayGain ?? '—'} dB
      </p>
      <p>
        {en ? 'Buffer' : '已缓冲'} · {engine.buffered.toFixed(1)} s　{en ? 'Retries' : '重试'} ·{' '}
        {engine.attempt}
      </p>
    </div>
  )
}
export function Advanced({ s, en, set, send }: Pick<Shared, 's' | 'en' | 'set' | 'send'>) {
  const p = s.prefs,
    cn = (a: string, b: string) => (en ? b : a)
  const [name, input] = useState(''),
    [taps, write] = useState(p.taps.join(', '))
  const values = taps
    .trim()
    .split(/[,，\s]+/)
    .map(Number)
  const range = (k: keyof Prefs, title: string, min: number, max: number, step = 1) => (
    <Slider
      label={title}
      min={min}
      max={max}
      step={step}
      value={Number(p[k])}
      neutral={min < 0 && max > 0 ? 0 : undefined}
      change={(n) => set({ [k]: n })}
    />
  )
  const check = (k: keyof Prefs, title: string) => (
    <label>
      {title}
      <input type="checkbox" checked={!!p[k]} onChange={() => set({ [k]: !p[k] })} />
    </label>
  )
  return (
    <>
      <div className="row wrap">
        <ClearField
          className="pattern"
          clearLabel={cn('清除预设名称', 'Clear preset name')}
          placeholder={cn('预设名称', 'Preset name')}
          maxLength={40}
          value={name}
          change={input}
        />
        <button
          className="pill"
          disabled={!name.trim()}
          onClick={() => {
            send({ type: 'saveEffect', id: name.trim() })
            input('')
          }}
        >
          {cn('存为预设', 'Save preset')}
        </button>
      </div>
      {s.presets.map((x) => (
        <div key={x.name} className="row">
          <button
            className="link"
            onClick={() => {
              set(x.values)
              write(x.values.taps.join(', '))
            }}
          >
            {x.name}
          </button>
          <button className="pill" onClick={() => send({ type: 'dropEffect', id: x.name })}>
            ×
          </button>
        </div>
      ))}
      {check('effectsOn', cn('启用音效', 'Enable effects'))}
      {range('pitch', cn('音调 · 半音', 'Pitch · semitones'), -12, 12)}
      {range('stereo', cn('立体声拓宽', 'Stereo width'), 0, 100)}
      {range('karaoke', cn('卡拉 OK · 中置消除', 'Karaoke'), 0, 100)}
      {range('echoDelay', cn('延迟 ms', 'Delay ms'), 200, 900, 10)}
      {range('echoFeedback', cn('回声反馈', 'Echo feedback'), 0, 65)}
      {range('reverb', cn('混响', 'Reverb'), 0, 45)}
      {range('room', cn('房间大小', 'Room size'), 18, 95)}
      {range('reverbFeedback', cn('混响反馈', 'Reverb feedback'), 0, 65)}
      {range('threshold', cn('压缩阈值 dB', 'Threshold dB'), -36, -3)}
      {range('ratio', cn('压缩比', 'Ratio'), 1, 8, 0.1)}
      {check('limiter', cn('限幅器', 'Limiter'))}
      {check('replay', 'ReplayGain')}
      {check('albumGain', cn('优先专辑增益', 'Prefer album gain'))}
      {check('fir', cn('启用 FIR 滤波', 'FIR filter'))}
      {p.fir && (
        <>
          <textarea
            className="name"
            rows={3}
            maxLength={5000}
            value={taps}
            onChange={(e) => write(e.target.value)}
          />
          <button
            disabled={!taps.trim() || !validCurve('taps', values)}
            className="pill"
            onClick={() => set({ taps: values })}
          >
            {cn('应用系数', 'Apply taps')} · {values.length}/257
          </button>
        </>
      )}
      <button
        className="pill"
        onClick={() => {
          set({ ...sound, speed: 1 })
          write('1')
        }}
      >
        {cn('恢复全部音效默认值', 'Reset all effects')}
      </button>
    </>
  )
}
