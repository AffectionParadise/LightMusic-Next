import { ActionSwitch } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { useMotion } from '../../lib/useMotion'
import { SettingExplanation } from '../settings/SettingExplanation'
import { useEffect, useRef, useState } from 'react'
import { frequencies } from '../../../../shared/model'
import { Segments } from '../../ui/Controls'
import { Slider, Spinner } from '../../ui/Inputs'
import { type EqualizerProps, PresetBar } from './EqualizerPresets'
import { Graph, hz } from './EqualizerGraph'
export { PresetCurve } from './EqualizerPresets'

export function Equalizer({
  p,
  en,
  set,
  saved,
  bins,
  spectrum,
  display
}: EqualizerProps & { bins?: number[]; spectrum: boolean; display: (v: boolean) => void }) {
  const { reduce } = useMotion(p)
  const root = useRef<HTMLDivElement>(null)
  const [active, mark] = useState(-1)
  useEffect(() => {
    if (active < 0) return
    // 键盘和焦点恢复可能高亮指针未进入的频段。指针操作跟随实际频段，包括捕获拖动。
    const controller = new AbortController()
    function follow(event: Event) {
      const target = event.target
      const band =
        target instanceof Element && root.current?.contains(target) ? target.closest('[data-band]') : null
      const next = band ? Number(band.getAttribute('data-band')) : -1
      if (next !== active) mark(next)
    }
    for (const event of ['pointermove', 'pointerdown', 'wheel'])
      window.addEventListener(event, follow, { capture: true, signal: controller.signal })
    document.documentElement.addEventListener('pointerleave', follow, { signal: controller.signal })
    window.addEventListener('blur', follow, { signal: controller.signal })
    return () => controller.abort()
  }, [active])
  const cn = (a: string, b: string) => (en ? b : a)
  const columns = {
    centers: cn('中心频率', 'Center') + ' · Hz',
    widths: cn('带宽', 'Width') + ' · Hz',
    peaks: cn('增益', 'Gain') + ' · dB'
  }
  const update = (key: 'eq' | 'peaks' | 'centers' | 'widths', i: number, n: number) =>
    set({
      [key]: p[key].map((v, j) => (i === j ? n : v))
    })
  return (
    <div className="equalizer" ref={root}>
      <SettingExplanation
        pref="parametric"
        title={cn('均衡器模式', 'Equalizer mode')}
        en={en}
        action={
          <div className="row eq-head">
            <Segments
              label={cn('均衡器模式', 'Equalizer mode')}
              items={en ? ['Graphic', 'Parametric'] : ['十段均衡器', '参数均衡器']}
              value={Number(p.parametric)}
              change={(i) => {
                mark(-1)
                set({ parametric: !!i })
              }}
            />
            <button
              className="pill"
              onClick={() =>
                set(p.parametric ? { peaks: p.peaks.map(() => 0) } : { eq: p.eq.map(() => 0) })
              }
            >
              <Icon name="eqZero" size={16} />
              {cn('增益归零', 'Flat')}
            </button>
          </div>
        }
      />
      <PresetBar p={p} en={en} set={set} saved={saved} />
      <div className="eq-display">
        <div
          className="eq-caption"
          data-tip={cn(
            '圆点代表单段增益，曲线显示各段叠加的频率响应。',
            'Points show individual gains. The line shows their combined response.'
          )}
        >
          <span>{cn('频率响应', 'Response')} · dB</span>
          {!reduce && !p.powerSave && (
            <button aria-pressed={spectrum} onClick={() => display(!spectrum)}><Icon name="equalizerSpectrum" size={15} cls="action-symbol" />
              {cn('播放频谱', 'Spectrum')}
            </button>
          )}
        </div>
        <Graph
          p={p}
          active={active}
          en={en}
          bins={spectrum ? bins : undefined}
          mark={mark}
          adjust={(i, gain) => update(p.parametric ? 'peaks' : 'eq', i, gain)}
        />
      </div>
      <ActionSwitch selected={p.parametric} className="eq-controls">
        {!p.parametric ? (
          <>
            <SettingExplanation pref="eq" title={cn('频段增益', 'Band gain')} en={en} />
            <div className="eq">
              {p.eq.map((gain, i) => (
                <div key={i} data-band={i} className={active === i ? 'hot' : ''}>
                  <Slider
                    label={frequencies[i] + 'Hz'}
                    unit=" dB"
                    min={-12}
                    max={12}
                    value={gain}
                    neutral={0}
                    vertical
                    active={(on) => mark(on ? i : -1)}
                    change={(n) => update('eq', i, n)}
                  />
                  <small>{hz(frequencies[i])}</small>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="param-grid param-head">
              <span>#</span>
              {(['centers', 'widths', 'peaks'] as const).map((key) => (
                <SettingExplanation key={key} pref={key} title={columns[key]} en={en} />
              ))}
            </div>
            {p.centers.map((_, i) => (
              <div
                className="param-grid"
                data-band={i}
                key={i}
                onPointerEnter={() => mark(i)}
                onPointerLeave={() => mark(-1)}
                onFocus={() => mark(i)}
                onBlur={() => mark(-1)}
              >
                <span>{i + 1}</span>
                {(['centers', 'widths', 'peaks'] as const).map((k) => (
                  <Spinner
                    key={k}
                    label={cn('频段 ', 'Band ') + (i + 1) + ' ' + columns[k]}
                    value={p[k][i]}
                    min={k === 'peaks' ? -12 : k === 'centers' ? 20 : 10}
                    max={k === 'peaks' ? 12 : 20000}
                    change={(n) => update(k, i, n)}
                  />
                ))}
              </div>
            ))}
          </>
        )}
      </ActionSwitch>
      <div className="eq-foot">
        {!p.effectsOn
          ? cn('音效已关闭 · 仅预览曲线', 'Effects off · Preview only')
          : p.parametric
            ? cn('回车确认数值，Esc 取消输入', 'Enter to apply, Esc to cancel')
            : cn('拖动圆点或推子调节，双击归零', 'Drag a point or fader · Double-click to reset')}
        <span>Hz / dB</span>
      </div>
    </div>
  )
}
