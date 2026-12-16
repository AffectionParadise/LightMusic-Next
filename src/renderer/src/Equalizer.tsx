import { SettingExplanation } from './SettingExplanation'
import { memo, useMemo, useState } from 'react'
import { frequencies, type Prefs } from '../../shared/model'
import type { Shared } from './App'
import { RotateCcw } from 'lucide-react'
import { Segments } from './Controls'
import { engine } from './dsp'
import { Slider, Spinner } from './Inputs'

const x = (hz: number) => 32 + (420 * Math.log10(hz / 20)) / 3
function hz(n: number) {
  return n < 1000 ? String(n) : +(n / 1000).toFixed(1) + 'k'
}
function db(n: number) {
  return (n > 0 ? '+' : '') + n
}

// Probe the same peaking filter configuration as audio.ts / dsp.ts without
// connecting a node to the playing session or changing its automation.
function response(probe: BiquadFilterNode, p: Prefs) {
  const centers = p.parametric ? p.centers : frequencies,
    gains = p.parametric ? p.peaks : p.eq
  const nyquist = probe.context.sampleRate / 2
  const bins = Float32Array.from({ length: 161 }, (_, i) => 20 * 1000 ** (i / 160))
  const magnitudes = new Float32Array(bins.length),
    phase = new Float32Array(bins.length)
  const values = new Float32Array(bins.length)
  const points = centers.map((center, i) => {
    const f = Math.min(nyquist, center)
    probe.frequency.value = f
    probe.Q.value = p.parametric ? Math.max(0.01, center / p.widths[i]) : 1.4
    probe.gain.value = gains[i]
    probe.getFrequencyResponse(bins, magnitudes, phase)
    magnitudes.forEach((v, j) => {
      if (Number.isFinite(v) && v > 0) values[j] += 20 * Math.log10(v)
    })
    return { freq: center, gain: gains[i] }
  })
  const limit = Math.max(12, Math.ceil(Math.max(...values.map(Math.abs)) / 6) * 6)
  const y = (gain: number) => 61 - (49 * gain) / limit
  const path = Array.from(values, (v, i) =>
    bins[i] <= nyquist ? x(bins[i]).toFixed(2) + ',' + y(v).toFixed(2) : ''
  ).join(' ')
  return { limit, points, y, path }
}

const Graph = memo(function Graph({ p, active, en }: { p: Prefs; active: number; en: boolean }) {
  const rate = engine.sampleRate || 44100
  const probe = useMemo(() => {
    const filter = new OfflineAudioContext(1, 1, rate).createBiquadFilter()
    filter.type = 'peaking'
    return filter
  }, [rate])
  const { limit, points, y, path } = useMemo(
    () => response(probe, p),
    [probe, p.eq, p.peaks, p.parametric, p.centers, p.widths]
  )
  const band = points[active]
  return (
    <svg
      className={'eq-graph' + (p.effectsOn ? '' : ' bypass')}
      viewBox="0 0 468 136"
      role="img"
      aria-label={en ? 'Equalizer response' : '均衡器频率响应'}
    >
      {[limit, limit / 2, 0, -limit / 2, -limit].map((v) => (
        <g key={v}>
          <line className={v === 0 ? 'zero' : ''} x1="32" x2="452" y1={y(v)} y2={y(v)} />
          <text textAnchor="end" x="26" y={y(v) + 3}>
            {db(v)}
          </text>
        </g>
      ))}
      {[20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].map((f) => (
        <g key={f}>
          <line x1={x(f)} x2={x(f)} y1="12" y2="110" />
          <text x={x(f)} y="127" textAnchor="middle">
            {hz(f)}
          </text>
        </g>
      ))}
      <polyline points={path} />
      {points.map((b, i) => (
        <circle
          key={i}
          cx={x(b.freq)}
          cy={y(b.gain)}
          r={active === i ? 4.8 : 2.8}
          className={active === i ? 'hot' : ''}
        />
      ))}
      {band && (
        <text className="eq-legend" textAnchor="end" x="447" y="25">
          {band.freq} Hz · {db(band.gain)} dB
        </text>
      )}
    </svg>
  )
})

export function Equalizer({ p, en, set }: { p: Prefs; en: boolean; set: Shared['set'] }) {
  const [active, mark] = useState(-1)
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
    <div className="equalizer">
      <SettingExplanation pref="parametric" title={cn('均衡器模式', 'Equalizer mode')} en={en} />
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
        <div className="grow" />
        <button
          className="pill"
          onClick={() => set(p.parametric ? { peaks: p.peaks.map(() => 0) } : { eq: p.eq.map(() => 0) })}
        >
          <RotateCcw size={16} aria-hidden />
          {cn('增益归零', 'Flat')}
        </button>
      </div>
      <Graph p={p} active={active} en={en} />
      {!p.parametric ? (
        <>
          <SettingExplanation pref="eq" title={cn('频段增益', 'Band gain')} en={en} />
          <div className="eq">
            {p.eq.map((gain, i) => (
              <div key={i} className={active === i ? 'hot' : ''}>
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
          </div>{' '}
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
      <div className="eq-foot">
        {!p.effectsOn
          ? cn('音效已关闭 · 仅预览曲线', 'Effects off · Preview only')
          : p.parametric
            ? cn('回车确认数值，Esc 取消输入', 'Enter to apply, Esc to cancel')
            : cn('双击滑块将该频段归零', 'Double-click a slider to reset its band')}
        <span>Hz / dB</span>
      </div>
    </div>
  )
}
