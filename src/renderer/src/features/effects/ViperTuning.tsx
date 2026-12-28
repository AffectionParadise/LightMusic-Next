import { Reveal } from '../../ui/Disclosure'
import {
  AudioLines,
  Check,
  ChevronDown,
  Gauge,
  Headphones,
  SlidersHorizontal,
  Speaker,
  Waves
} from 'lucide-react'
import {
  dynamicModels,
  fireCurves,
  roomAreas,
  roomWidths,
  viperDefaults,
  viperLimits
} from '../../../../shared/viper'
import type { Shared } from '../../lib/appContract'
import { Slider } from '../../ui/Inputs'
import { MenuButton } from '../../ui/Popups'
import { SettingExplanation } from '../settings/SettingExplanation'
import { controls, Module } from './Effects'
import { PresetCurve } from './Equalizer'

type Props = Pick<Shared, 's' | 'set' | 'send' | 'en'>

export function ModelMenu(props: Props) {
  const {
    s: { prefs: p },
    set,
    en
  } = props
  const current = dynamicModels.find((m) => m.id === p.viperMonitor)
  const label = en ? 'Dynamic system models' : '动态系统设备模型'
  const locale = en ? 'en' : 'zh'
  return (
    <MenuButton
      title={label}
      cls="viper-model"
      menuClass="preset-menu"
      content={
        <>
          <div className="menu-heading">{label}</div>
          {dynamicModels.map((m) => (
            <button
              key={m.id}
              role="menuitemradio"
              type="button"
              aria-checked={current === m}
              onClick={() => set({ viperMonitor: m.id, viperDynamic: p.viperDynamic || 33 })}
            >
              <Headphones size={15} />
              <span>{m[locale]}</span>
              {current === m && <Check size={15} />}
            </button>
          ))}
        </>
      }
    >
      <Headphones size={14} />
      <span>{current?.[locale] ?? (en ? 'More models' : '更多设备')}</span>
      <ChevronDown size={13} />
    </MenuButton>
  )
}

export function ViperTuning({ section, ...props }: Props & { section: number }) {
  const { set, en } = props
  const { p, range, check, reset, tr } = controls(props)
  const slider = (k: keyof typeof viperLimits, label: string, unit = '%', step = 1) =>
    range(k, label, viperLimits[k][0], viperLimits[k][1], step, unit, viperDefaults[k])
  const dimension = (key: 'viperArea' | 'viperRoomWidth', label: string, scale: number[], unit: string) => (
    <SettingExplanation pref={key} title={label} en={en}>
      <Slider
        label={label}
        scale={scale}
        unit={unit}
        min={0}
        max={scale.length - 1}
        neutral={viperDefaults[key]}
        value={Math.round(p[key])}
        change={(i) => set({ [key]: i })}
      />
    </SettingExplanation>
  )
  if (section === 4)
    return (
      <div className="viper-fire">
        <Module
          icon={AudioLines}
          title={tr('十段均衡', 'Ten-band EQ')}
          en={en}
          reset={reset('viperEq', 'viperBands')}
        >
          {check('viperEq', tr('启用 ViPER 均衡', 'Enable ViPER EQ'))}
          <div className="viper-curves">
            {fireCurves.map((curve) => (
              <button
                key={curve.en}
                type="button"
                aria-pressed={curve.values.every((n, i) => n === p.viperBands[i])}
                onClick={() => set({ viperEq: true, viperBands: [...curve.values] })}
              >
                <PresetCurve gains={curve.values} />
                {en ? curve.en : curve.zh}
              </button>
            ))}
          </div>
          <SettingExplanation pref="viperBands" en={en} title={tr('自定义曲线', 'Custom curve')} />
          <div className="eq viper-bands">
            {p.viperBands.map((value, i) => {
              const hz = 31.25 * 2 ** i
              const label = hz >= 1000 ? hz / 1000 + ' kHz' : hz + ' Hz'
              return (
                <div key={i}>
                  <Slider
                    vertical
                    signed
                    label={label}
                    value={value}
                    min={-12}
                    max={12}
                    neutral={0}
                    step={0.05}
                    unit=" dB"
                    change={(v) =>
                      set({ viperEq: true, viperBands: p.viperBands.map((x, j) => (i === j ? v : x)) })
                    }
                  />
                  <span>{hz >= 1000 ? hz / 1000 + 'k' : Math.floor(hz)}</span>
                </div>
              )
            })}
          </div>
        </Module>
      </div>
    )
  if (section === 5)
    return (
      <>
        <div className="studio-column">
          <Module
            title={tr('房间与反射', 'Room geometry')}
            en={en}
            icon={Waves}
            reset={reset('viperVerb', 'viperArea', 'viperRoomWidth', 'viperDamping')}
          >
            {check('viperVerb', tr('数字混响', 'Digital reverb'))}
            {dimension('viperArea', tr('房间面积', 'Floor area'), roomAreas, ' m²')}
            {dimension('viperRoomWidth', tr('房间宽度', 'Room width'), roomWidths, ' m')}
            {slider('viperDamping', tr('高频阻尼', 'Damping'))}
          </Module>
          <Module
            title={tr('混响比例', 'Reverb mix')}
            en={en}
            icon={AudioLines}
            reset={reset('viperDry', 'viperReverbWet')}
          >
            {slider('viperDry', tr('直达声', 'Dry level'))}
            {slider('viperReverbWet', tr('反射声', 'Wet level'))}
          </Module>
        </div>
        <div className="studio-column">
          <Module
            title={tr('扬声器优化', 'Speaker tuning')}
            en={en}
            icon={Speaker}
            reset={reset('viperSpeaker', 'viperSpeakerLow', 'viperSpeakerHigh')}
          >
            {check('viperSpeaker', tr('小音箱优化', 'Small speakers'))}
            {slider('viperSpeakerLow', tr('低频截止', 'Low cutoff'), ' Hz', 10)}
            {slider('viperSpeakerHigh', tr('高频柔化', 'Treble roll-off'), ' Hz', 100)}
          </Module>
          <Module
            title={tr('通道与输出', 'Channels & output')}
            en={en}
            icon={SlidersHorizontal}
            reset={reset('viperBalance', 'viperIrCross')}
          >
            {slider('viperBalance', tr('左右平衡', 'Balance'))}
            {slider('viperIrCross', tr('卷积跨声道', 'IR channel blend'))}
          </Module>
        </div>
      </>
    )
  return (
    <>
      <div className="studio-column">
        <Module
          icon={AudioLines}
          title={tr('处理方式', 'Processing')}
          en={en}
          reset={reset('viperReference', 'viperLatency')}
        >
          {check('viperReference', tr('原版响应校准', 'Reference tuning'))}
          <Reveal>
            {p.viperReference && check('viperLatency', tr('匹配原版延迟', 'Match driver latency'))}
          </Reveal>
        </Module>
        <Module
          icon={Gauge}
          title={tr('场效应压缩', 'FET compression')}
          en={en}
          reset={reset('viperFet', 'viperAutoKnee', 'viperKnee', 'viperKneeGain')}
        >
          {check('viperFet', tr('启用压缩', 'Enable compressor'))}
          {check('viperAutoKnee', tr('自动拐点', 'Auto knee'))}
          <Reveal>
            {!p.viperAutoKnee && slider('viperKnee', tr('拐点宽度', 'Knee width'), ' dB', 0.5)}
          </Reveal>
          {slider('viperKneeGain', tr('拐点迟滞', 'Knee hysteresis'))}
        </Module>
        <Module
          icon={AudioLines}
          title={tr('增益补偿', 'Make-up gain')}
          en={en}
          reset={reset('viperAutoGain', 'viperMakeup')}
        >
          {check('viperAutoGain', tr('自动补偿', 'Auto make-up'))}
          <Reveal>
            {!p.viperAutoGain && slider('viperMakeup', tr('手动补偿', 'Manual gain'), ' dB', 0.5)}
          </Reveal>
        </Module>
      </div>
      <div className="studio-column">
        <Module
          icon={SlidersHorizontal}
          title={tr('瞬态与恢复', 'Transients & release')}
          en={en}
          reset={reset('viperCrest', 'viperAdapt', 'viperAutoAttack', 'viperAutoRelease')}
        >
          {check('viperAutoAttack', tr('自动启动时间', 'Adaptive attack'))}
          {check('viperAutoRelease', tr('自动恢复时间', 'Adaptive release'))}
          {slider('viperCrest', tr('峰均余量', 'Crest allowance'), ' dB', 0.5)}
          {slider('viperAdapt', tr('自适应延长', 'Adaptive extension'), ' ms', 10)}
        </Module>
        <Module
          title={tr('交叉馈送', 'Crossfeed')}
          en={en}
          icon={Headphones}
          reset={reset('viperCrossfeed')}
        >
          <div className="viper-curves viper-cure">
            {[0, 30, 60, 100].map((v, i) => (
              <button
                type="button"
                key={v}
                aria-pressed={p.viperCrossfeed === v}
                onClick={() => set({ viperCrossfeed: v })}
              >
                {(en ? ['Off', 'Light', 'Medium', 'Strong'] : ['关闭', '轻度', '中度', '强劲'])[i]}
              </button>
            ))}
          </div>
          {slider('viperCrossfeed', tr('馈送强度', 'Crossfeed level'))}
        </Module>
      </div>
    </>
  )
}
