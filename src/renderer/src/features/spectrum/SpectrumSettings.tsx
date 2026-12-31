import { Reveal } from '../../ui/Disclosure'
import { useMotion } from '../../lib/useMotion'
import { SettingExplanation, SettingRow } from '../settings/SettingExplanation'
import { Icon, Segments, spectrumIcons } from '../../ui/Controls'
import { Check } from 'lucide-react'
import {
  mel,
  spectrumRates,
  spectrumTypes,
  spectrumNames,
  spectrumEnglish
} from '../../../../core/spectrum'
import type { Shared } from '../../lib/appContract'
import { Slider } from '../../ui/Inputs'
import { Spectrum } from './Spectrum'

export function SpectrumSettings({ s, en, set }: Pick<Shared, 's' | 'en' | 'set'>) {
  const p = s.prefs
  const { reduce } = useMotion(p)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const limit = p.powerSave || reduce
  const labels = en ? spectrumEnglish : spectrumNames
  const ticks = [55, 500, 2000, ...(p.spectrumMax >= 10000 ? [5000] : []), p.spectrumMax]
  const hz = (freq: number) => (freq >= 1000 ? freq / 1000 + 'k' : String(freq))
  return (
    <div className="spectrum-layout">
      <div className="pref-card">
        <div className="spectrum-monitor">
          <div className="spectrum-caption">
            <strong data-live={s.playing || undefined}>
              {s.playing ? cn('实时频谱', 'Live spectrum') : cn('静态示例', 'Static example')}
            </strong>
            <span>Hz</span>
          </div>
          <Spectrum p={p} session={s.session} playing={s.playing} suspended={s.mini} />
          <div className="spectrum-axis" aria-hidden="true">
            {ticks.map((freq) => (
              <span
                key={freq}
                style={{ left: (100 * (mel(freq) - mel(55))) / (mel(p.spectrumMax) - mel(55)) + '%' }}
              >
                {hz(freq)}
              </span>
            ))}
          </div>
        </div>
        <SettingExplanation pref="spectrumType" title={cn('频谱样式', 'Spectrum style')} en={en} />
        <div className="spectrum-modes" role="radiogroup" aria-label={cn('频谱样式', 'Spectrum style')}>
          {spectrumTypes.map((mode, i) => (
            <label key={mode}>
              <input
                type="radio"
                name="spectrumType"
                checked={p.spectrumType === mode}
                onChange={() => set({ spectrumType: mode })}
              />
              <Icon name={spectrumIcons[mode]} />
              {labels[i]}
              {p.spectrumType === mode && <Check className="spectrum-check" aria-hidden="true" />}
            </label>
          ))}
        </div>
      </div>
      <div className="pref-card spectrum-tuning">
        <SettingRow pref="spectrum" title={cn('显示频谱', 'Show spectrum')} en={en}>
          <input type="checkbox" checked={p.spectrum} onChange={() => set({ spectrum: !p.spectrum })} />
        </SettingRow>
        <SettingRow pref="spectrumFps" title={cn('刷新率上限', 'Frame rate limit')} en={en}>
          <select
            disabled={limit}
            value={limit ? 12 : p.spectrumFps}
            onChange={(e) => set({ spectrumFps: Number(e.target.value) })}
          >
            {limit && (
              <option value={12}>
                {reduce ? cn('减少动画', 'Reduced motion') : cn('节能', 'Power saving')} · 12 FPS
              </option>
            )}
            {spectrumRates.map((rate) => (
              <option key={rate} value={rate}>
                {rate ? rate + ' FPS' : cn('跟随屏幕', 'Match display')}
              </option>
            ))}
          </select>
        </SettingRow>
        <SettingExplanation pref="spectrumResponse" title={cn('响应速度', 'Response')} en={en}>
          <div className="segment-setting">
            <span>{cn('响应速度', 'Response')}</span>
            <Segments
              label={cn('响应速度', 'Response')}
              value={['smooth', 'balanced', 'fast'].indexOf(p.spectrumResponse)}
              items={en ? ['Smooth', 'Normal', 'Fast'] : ['平缓', '标准', '敏捷']}
              change={(i) => set({ spectrumResponse: ['smooth', 'balanced', 'fast'][i] })}
            />
          </div>
        </SettingExplanation>
        <SettingExplanation pref="spectrumAlpha" title={cn('不透明度', 'Opacity')} en={en}>
          <Slider
            label={cn('不透明度', 'Opacity')}
            value={p.spectrumAlpha}
            min={10}
            max={100}
            unit="%"
            change={(n) => set({ spectrumAlpha: n })}
          />
        </SettingExplanation>
        <SettingExplanation pref="spectrumStep" title={cn('频带间距', 'Band spacing')} en={en}>
          <Slider
            label={cn('频带间距', 'Band spacing')}
            value={p.spectrumStep}
            step={0.5}
            min={4}
            max={12}
            unit=" px"
            change={(n) => set({ spectrumStep: n })}
          />
        </SettingExplanation>
        <SettingExplanation pref="spectrumMax" title={cn('频率上限', 'Upper frequency')} en={en}>
          <Slider
            label={cn('频率上限', 'Upper frequency')}
            value={p.spectrumMax / 1000}
            min={4}
            max={20}
            step={0.5}
            unit=" kHz"
            change={(n) => set({ spectrumMax: n * 1000 })}
          />
        </SettingExplanation>
        <SettingRow pref="spectrumGradient" title={cn('透明渐变', 'Opacity gradient')} en={en}>
          <input
            type="checkbox"
            checked={p.spectrumGradient}
            onChange={() => set({ spectrumGradient: !p.spectrumGradient })}
          />
        </SettingRow>
        <SettingRow pref="spectrumPeak" title={cn('保留峰值', 'Peak hold')} en={en}>
          <input
            type="checkbox"
            checked={p.spectrumPeak && !reduce}
            disabled={reduce}
            onChange={() => set({ spectrumPeak: !p.spectrumPeak })}
          />
        </SettingRow>
        <Reveal>
          {limit && (
            <p className="pref-note">
              {cn(
                '当前限制为 12 FPS。可在「设置 → 动画与性能」调整节能模式和减少动画。',
                'Limited to 12 FPS. Adjust power saving and reduced motion in Settings → Motion & performance.'
              )}
            </p>
          )}
        </Reveal>
      </div>
    </div>
  )
}
