import { memo, useRef, useState } from 'react'
import {
  Activity,
  AudioWaveform,
  Check,
  Headphones,
  ChartSpline,
  Sparkles,
  Waves,
  Disc3,
  AudioLines,
  Volume2,
  Gauge,
  Orbit,
  SlidersHorizontal
} from 'lucide-react'
import { viperModes, viperDefaults, viperLimits, viperProfiles } from '../../../../shared/viper'
import type { Shared } from '../../App'
import { engine } from '../../audio/dsp'
import { viperFilters, type ViperTone } from '../../audio/viper'
import { Segments } from '../../ui/Controls'
import { SettingExplanation } from '../settings/SettingExplanation'
import { controls, Module } from './Effects'
import { DdcPanel, DdcTools } from './DdcPanel'
import { ImpulsePicker } from './ImpulsePicker'
import { ViperTuning, ModelMenu } from './ViperTuning'
import { ViperDevices } from './ViperDevices'
import { ViperImport } from './ViperImport'
import './viper.css'

// Magnitude of the two linear filters only. Neither a live spectrum nor a
// prediction of nonlinear overtones, channel interaction or peak reduction.
function magnitude(c: number[], w: number) {
  const power = (a: number, b: number, d: number) =>
    (a + b * Math.cos(w) + d * Math.cos(2 * w)) ** 2 + (b * Math.sin(w) + d * Math.sin(2 * w)) ** 2
  return 10 * Math.log10(power(c[0], c[1], c[2]) / power(1, c[3], c[4]))
}

const ToneCurve = memo(function ToneCurve({
  rate,
  en,
  ...params
}: ViperTone & {
  rate: number
  en: boolean
}) {
  const plan = viperFilters(params, rate)
  const points = Array.from({ length: 121 }, (_, i) => {
    const w = (2 * Math.PI * 20 * 1000 ** (i / 120)) / rate
    const db = magnitude(plan.bass, w) + magnitude(plan.clarity, w)
    return i * 3 + ',' + (54 - 2.65 * db).toFixed(2)
  }).join(' ')
  return (
    <div className="viper-curve">
      <span>
        {en ? 'Bass + clarity · filter response' : '低频与清晰度 · 滤波响应'}
        <span>0 – +17 dB</span>
      </span>
      <svg viewBox="0 0 360 56" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 6H360 M0 30H360 M0 54H360 M120 0V56 M240 0V56" stroke="currentColor" opacity=".15" />
        <polygon points={'0,54 ' + points + ' 360,54'} fill="currentColor" opacity=".14" />
        <polyline
          points={points}
          stroke="currentColor"
          fill="none"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div>
        <span>20 Hz</span>
        <span>200</span>
        <span>2k</span>
        <span>20k</span>
      </div>
    </div>
  )
})

type Props = Pick<Shared, 's' | 'set' | 'send' | 'en'>
export function ViperPanel(props: Props) {
  const [section, select] = useState(0)
  const panel = useRef<HTMLDivElement>(null)
  const { en, set } = props
  const { p, range, check, reset, tr } = controls(props)
  const conflicts = [
    p.viperSpeaker &&
      (p.viperRoom !== 'off' || p.viperCrossfeed) &&
      tr('音箱模式已暂停耳机环绕和交叉馈送', 'Speaker mode bypasses headphone room and crossfeed'),
    p.viperFet &&
      p.viperAutoGain &&
      p.viperAgc &&
      tr('自动增益优先，暂停自动补偿', 'AGC overrides auto make-up'),
    p.viperFet && p.compress && tr('两级压缩已启用', 'Two compressors active'),
    p.viperVerb &&
      !p.viperDry &&
      !p.viperReverbWet &&
      tr('两路混响电平为零，当前静音', 'Dry and wet levels are both zero'),
    p.viperVerb && p.reverb && tr('两路混响已启用', 'Two room effects active'),
    p.viperEq &&
      (p.parametric || p.eq.some(Boolean)) &&
      tr('两组均衡叠加，请留意增益', 'Two EQs active. Watch headroom.'),
    p.viperAgc && p.replay && tr('回放增益会继续调整已平衡的音量', 'AGC follows track normalization'),
    p.viperBalance && p.pan && tr('左右平衡与主声像叠加', 'Both balance controls are active'),
    p.viperIrCross &&
      (!p.viperImpulse || !p.viperWet) &&
      tr('选择脉冲并提高湿声以启用跨声道', 'Load an IR and raise wet mix to blend channels')
  ].filter(Boolean)
  const status = props.s.mePlayback
    ? tr('受保护音轨不经过本地处理', 'Protected audio bypasses local processing')
    : !p.effectsOn
      ? tr('音效总开关已关闭，参数仍会保留。', 'Effects are bypassed. Your adjustments are saved.')
      : engine.state === 'failed' || engine.state === 'unavailable'
        ? tr('音频处理器不可用，本页增强未生效。', 'Audio processor unavailable. Enhancement is inactive.')
        : !p.viperEnabled
          ? tr(
              '选择方案开启本页，或打开增强试听当前参数。',
              'Select a profile or enable this stage to hear your settings.'
            )
          : p.mono
            ? tr('单声道已开启，立体声处理暂停。', 'Mono is on. Stereo effects are inactive.')
            : conflicts.length
              ? conflicts.join(' · ')
              : section === 6 && !p.viperFet
                ? tr('启用压缩后可试听 FET 参数', 'Enable FET to hear compression settings')
                : tr('关闭增强可对比原声。', 'Bypass this stage to compare.')
  const mode = (key: keyof typeof viperModes, label: string, items: string[]) => {
    const choices = viperModes[key]
    const model = key === 'viperMonitor' && choices.indexOf(p[key]) >= items.length
    return (
      <SettingExplanation
        pref={key}
        en={en}
        title={label}
        action={
          <>
            {key === 'viperMonitor' && <ModelMenu {...props} />}
            <Segments
              label={label}
              value={model ? items.length : choices.indexOf(p[key])}
              items={model ? [...items, tr('模型', 'Model')] : items}
              change={(i) => {
                if (!model || i < items.length) set({ [key]: choices[i] })
              }}
            />
          </>
        }
      />
    )
  }
  function slider(key: keyof typeof viperLimits, name: string, unit = '%', step = 1) {
    const [min, max] = viperLimits[key]
    return range(key, name, min, max, step, unit, viperDefaults[key])
  }
  return (
    <div className="viper-panel" ref={panel}>
      <section className="viper-bar" aria-label={tr('ViPER 风格方案', 'ViPER style profiles')}>
        {section === 3 ? (
          <DdcTools {...props} />
        ) : (
          <>
            {check('viperEnabled', tr('启用增强', 'Enable stage'))}
            <div className="viper-profiles">
              {viperProfiles.map(({ zh, en: english, values: preset }) => {
                const values = {
                  ...preset,
                  viperReference: p.viperReference,
                  viperLatency: p.viperLatency,
                  viperDry: p.viperReference ? preset.viperDry : preset.viperDry * 2
                }
                const picked = Object.entries(values).every(([k, v]) =>
                  k === 'viperBands'
                    ? values.viperBands.every((n, i) => p.viperBands[i] === n)
                    : p[k as keyof typeof values] === v
                )
                return (
                  <button key={english} aria-pressed={picked} onClick={() => set(values)}>
                    <Check size={14} aria-hidden />
                    {en ? english : zh}
                  </button>
                )
              })}
            </div>
            <ViperImport {...props} />
          </>
        )}
        <div className="viper-nav">
          <Segments
            label={tr('蝰蛇音效分组', 'ViPER groups')}
            items={
              en
                ? ['Tone', 'Dynamics', 'Space', 'DDC', 'EQ', 'Room', 'FET+', 'Devices']
                : ['音色', '动态', '空间卷积', 'DDC 校正', '均衡', '混响输出', '进阶', '设备导出']
            }
            value={section}
            change={(i) => {
              select(i)
              panel.current?.closest('.studio-body')?.scrollTo(0, 0)
            }}
          />
          <span role="status" data-conflict={!!conflicts.length && section !== 3 && p.viperEnabled}>
            {section === 3
              ? tr(
                  '校正独立于音色方案，受音效总开关控制。',
                  'DDC follows the effects master switch independently of tone profiles.'
                )
              : section === 7 ? tr('绑定输出设备或导出当前音色。','Link an output or export your sound.') : status}
          </span>
        </div>
      </section>
      <div className="studio-grid" key={section} data-section={section}>
        {section === 3 && <DdcPanel {...props} />}
        {section === 7 && <ViperDevices {...props} />}
        {section >= 4 && section < 7 && <ViperTuning {...props} section={section} />}
        {section === 0 && (
          <>
            <div className="studio-column">
              <Module
                title={tr('低频增强', 'Bass enhancement')}
                icon={AudioWaveform}
                en={en}
                reset={reset('viperBassMode', 'viperBassHz', 'viperBass')}
              >
                {mode(
                  'viperBassMode',
                  tr('低频模式', 'Bass mode'),
                  en
                    ? ['Natural', 'Pure+', 'Sub', 'Punch', 'Harmonic']
                    : ['自然', '醇低音+', '低音炮', '鼓点', '谐波']
                )}
                {slider('viperBassHz', tr('目标频率', 'Bass frequency'), ' Hz', 1)}
                {slider('viperBass', tr('低频增益', 'Bass gain'), ' dB', 0.1)}
              </Module>
              <Module
                title={tr('清晰度', 'Clarity')}
                icon={Sparkles}
                en={en}
                reset={reset('viperClarityMode', 'viperClarity')}
              >
                {mode(
                  'viperClarityMode',
                  tr('清晰度模式', 'Clarity mode'),
                  en
                    ? ['Natural', 'OZone+', 'XHiFi', 'Vocal', 'Air']
                    : ['自然', '醇氧+', 'XHiFi', '人声', '空气感']
                )}
                {slider('viperClarity', tr('清晰度增益', 'Clarity gain'), ' dB', 0.1)}
              </Module>
            </div>
            <div className="studio-column">
              <Module
                title={tr('泛音与暖色', 'Overtones & warmth')}
                icon={Disc3}
                en={en}
                reset={reset('viperTube', 'viperAnalog', 'viperExciter')}
              >
                {slider('viperTube', tr('电子管暖色', 'Tube warmth'))}
                {slider('viperAnalog', tr('复古功放', 'AnalogX style'))}
                {slider('viperExciter', tr('频谱扩展', 'Spectrum extension'))}
              </Module>
              <Module
                title={tr('输出与频响', 'Output & response')}
                icon={ChartSpline}
                en={en}
                reset={reset('viperTrim')}
              >
                {slider('viperTrim', tr('输出电平', 'Output level'), ' dB', 0.1)}
                <ToneCurve
                  rate={engine.sampleRate || 48000}
                  en={en}
                  viperReference={p.viperReference}
                  viperBass={p.viperBass}
                  viperBassMode={p.viperBassMode}
                  viperBassHz={p.viperBassHz}
                  viperClarity={p.viperClarity}
                  viperClarityMode={p.viperClarityMode}
                />
              </Module>
            </div>
          </>
        )}
        {section === 1 && (
          <>
            <div className="studio-column">
              <Module
                title={tr('回放增益', 'Playback gain')}
                icon={Volume2}
                en={en}
                reset={reset('viperAgc', 'viperMaxGain', 'viperTarget')}
              >
                {slider('viperAgc', tr('自动增益强度', 'Automatic gain'))}
                {slider('viperMaxGain', tr('最大增益倍数', 'Maximum gain'), '×', 0.5)}
                {slider('viperTarget', tr('目标电平', 'Target level'), ' dBFS', 0.5)}
              </Module>
              <Module
                title={tr('动态系统', 'Dynamic system')}
                icon={Activity}
                en={en}
                reset={reset('viperMonitor', 'viperDynamic', 'viperCeiling')}
              >
                {mode(
                  'viperMonitor',
                  tr('低音监听设备', 'Bass voicing'),
                  en ? ['Buds', 'Headphones', 'Speaker'] : ['耳塞', '头戴', '音箱']
                )}
                {slider('viperDynamic', tr('动态低音', 'Dynamic bass'))}
                {slider('viperCeiling', tr('输出限幅', 'Peak ceiling'), ' dBFS', 0.1)}
              </Module>
            </div>
            <div className="studio-column">
              <Module
                title={tr('场效应压缩', 'FET compression')}
                icon={Gauge}
                en={en}
                reset={reset('viperFet', 'viperThreshold', 'viperRatio')}
              >
                {check('viperFet', tr('启用压缩', 'Enable compressor'))}
                {slider('viperThreshold', tr('工作门限', 'Threshold'), ' dBFS', 0.5)}
                {slider('viperRatio', tr('压缩比', 'Ratio'), '∶1', 0.5)}
              </Module>
              <Module
                title={tr('压缩时间', 'Compressor timing')}
                icon={SlidersHorizontal}
                en={en}
                reset={reset('viperAttack', 'viperRelease')}
              >
                {slider('viperAttack', tr('启动时间', 'Attack'), ' ms', 0.1)}
                {slider('viperRelease', tr('恢复时间', 'Release'), ' ms', 5)}
              </Module>
            </div>
          </>
        )}
        {section === 2 && (
          <>
            <div className="studio-column">
              <Module
                title={tr('场环绕', 'Field surround')}
                icon={Orbit}
                en={en}
                reset={reset('viperField', 'viperCenter', 'viperMonoBass')}
              >
                {slider('viperField', tr('声场强度', 'Field strength'))}
                {slider('viperCenter', tr('中央强度', 'Center level'), ' dB', 0.5)}
                {slider('viperMonoBass', tr('低频居中', 'Mono bass'))}
              </Module>
              <Module
                title={tr('差分环绕', 'Differential surround')}
                icon={AudioLines}
                en={en}
                reset={reset('viperSurround', 'viperDelay')}
              >
                {slider('viperSurround', tr('差分环绕', 'Differential surround'))}
                {slider('viperDelay', tr('环绕延迟', 'Surround delay'), ' ms')}
              </Module>
            </div>
            <div className="studio-column">
              <Module
                title={tr('耳机环绕', 'Headphone surround')}
                icon={Headphones}
                en={en}
                reset={reset('viperRoom', 'viperCrossfeed')}
              >
                {mode(
                  'viperRoom',
                  tr('虚拟空间', 'Virtual room'),
                  en
                    ? ['Off', 'Near', 'Studio', 'Stage', 'Hall', 'Film']
                    : ['关闭', '近场', '录音室', '舞台', '大厅', '影院']
                )}
                {slider('viperCrossfeed', tr('交叉馈送', 'Crossfeed'))}
              </Module>
              <Module
                title={tr('卷积器', 'Convolver')}
                icon={Waves}
                en={en}
                reset={reset('viperImpulse', 'viperWet')}
              >
                <ImpulsePicker {...props} />
                {slider('viperWet', tr('湿声比例', 'Wet mix'))}
              </Module>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
