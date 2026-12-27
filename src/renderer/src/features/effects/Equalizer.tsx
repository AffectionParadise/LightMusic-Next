import { ActionSwitch } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { useMotion } from '../../lib/useMotion'
import { SettingExplanation } from '../settings/SettingExplanation'
import { eqPresets, graphicPreset } from '../../../../shared/eqPresets'
import { MenuButton } from '../../ui/Popups'
import { Fragment, useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { frequencies, type Prefs } from '../../../../shared/model'
import type { Shared } from '../../App'
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { Segments } from '../../ui/Controls'
import { engine } from '../../audio/dsp'
import { Slider, Spinner } from '../../ui/Inputs'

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

// The analyser reports relative FFT magnitudes. These bars use a separate
// baseline, never the EQ's gain axis or a second audio connection.
function spectrumHeights(bins: number[], rate: number) {
  const bars = new Array<number>(96).fill(0)
  for (let i = 1; i < bins.length; i++) {
    const hz = (i * rate) / (2 * bins.length)
    if (hz > 20000) break
    if (hz < 20) continue
    const band = Math.min(95, Math.floor(32 * Math.log10(hz / 20)))
    bars[band] = Math.max(bars[band], bins[i] / 255)
  }
  return bars
}
function OutputSpectrum({ bins, rate }: { bins: number[]; rate: number }) {
  const path = useMemo(
    () =>
      spectrumHeights(bins, rate)
        .map((v, i) => {
          if (!v) return ''
          return 'M' + (34.2 + i * 4.375).toFixed(2) + ' 110v-' + (93 * v).toFixed(1)
        })
        .join(''),
    [bins, rate]
  )
  return <path className="eq-output" d={path} aria-hidden />
}

type GraphProps = {
  p: Prefs
  active: number
  en: boolean
  bins?: number[]
  mark: (n: number) => void
  adjust: (i: number, value: number) => void
}
function Graph({ p, active, en, bins, mark, adjust }: GraphProps) {
  const rate = engine.sampleRate || 44100
  const id = useId()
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
  const drag = useRef<
    | {
        target: SVGGElement
        pointer: number
        start: number
        last: number
        index: number
        scale: number
        origin: number
      }
    | undefined
  >(undefined)
  const current = useRef(adjust)
  current.current = adjust
  function finish(cancel: boolean) {
    const d = drag.current
    if (!d) return
    drag.current = undefined
    if (cancel && d.start !== d.last) current.current(d.index, d.start)
    if (d.target.hasPointerCapture(d.pointer)) d.target.releasePointerCapture(d.pointer)
    mark(-1)
  }
  useEffect(() => {
    const cancel = () => finish(true)
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && drag.current) {
        e.preventDefault()
        e.stopPropagation()
        cancel()
      }
    }
    window.addEventListener('blur', cancel)
    window.addEventListener('keydown', escape, true)
    return () => {
      window.removeEventListener('blur', cancel)
      window.removeEventListener('keydown', escape, true)
    }
  }, [])
  function move(e: PointerEvent<SVGGElement>) {
    const d = drag.current
    if (!d || e.pointerId !== d.pointer) return
    const gain = Math.min(12, Math.max(-12, Math.round(d.start + (d.origin - e.clientY) * d.scale)))
    if (gain === d.last) return
    d.last = gain
    adjust(d.index, gain)
  }
  const desc = en
    ? 'Drag a point vertically to adjust gain. Double-click to reset.'
    : '上下拖动圆点调节增益，双击归零。'
  return (
    <svg
      className={'eq-graph' + (p.effectsOn ? '' : ' bypass')}
      viewBox="0 0 468 136"
      role="img"
      aria-label={en ? 'Equalizer response' : '均衡器频率响应'}
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity=".26" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
        </linearGradient>
      </defs>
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
      {bins && <OutputSpectrum bins={bins} rate={rate} />}
      <polygon
        className="eq-area"
        points={path + ' ' + Math.min(452, x(rate / 2)) + ',110 32,110'}
        fill={'url(#' + id + ')'}
      />
      {band && <line className="eq-guide" x1={x(band.freq)} x2={x(band.freq)} y1={12} y2={110} />}
      <polyline points={path} />
      {points.map((b, i) => (
        <g
          className="eq-point"
          key={i}
          data-band={i}
          data-tip={b.freq + ' Hz · ' + db(b.gain) + ' dB · ' + desc}
          aria-label={b.freq + ' Hz · ' + db(b.gain) + ' dB'}
          onPointerEnter={() => {
            if (!drag.current) mark(i)
          }}
          onPointerLeave={() => {
            if (!drag.current) mark(-1)
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0 || drag.current) return
            const scale = e.currentTarget.getScreenCTM()?.d
            if (!scale) return
            e.preventDefault()
            mark(i)
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = {
              target: e.currentTarget,
              pointer: e.pointerId,
              start: b.gain,
              last: b.gain,
              index: i,
              origin: e.clientY,
              scale: limit / (49 * scale)
            }
          }}
          onPointerMove={move}
          onPointerUp={(e) => {
            if (drag.current?.pointer === e.pointerId) {
              move(e)
              finish(false)
            }
          }}
          onPointerCancel={() => finish(true)}
          onLostPointerCapture={() => finish(true)}
          onDoubleClick={() => adjust(i, 0)}
        >
          <circle
            cx={x(b.freq)}
            cy={y(b.gain)}
            r={active === i ? 4.7 : 3.4}
            className={active === i ? 'hot' : ''}
          />
          <rect x={x(b.freq) - 9} y={y(b.gain) - 10} width={18} height={20} fill="transparent" />
        </g>
      ))}
      {band && (
        <text
          className="eq-legend"
          textAnchor={band.freq > 3500 ? 'start' : 'end'}
          x={band.freq > 3500 ? 39 : 447}
          y="25"
        >
          {band.freq} Hz · {db(band.gain)} dB
        </text>
      )}
    </svg>
  )
}

type EqualizerProps = { p: Prefs; en: boolean; set: Shared['set']; saved: Shared['s']['presets'] }

export function PresetCurve({ gains, centers }: { gains: readonly number[]; centers?: readonly number[] }) {
  const points = gains
    .map((gain, i) => ({
      x: 1 + 44 * (centers ? Math.log10(centers[i] / 20) / 3 : i / (gains.length - 1)),
      y: 11 - Math.max(-10, Math.min(10, gain * 1.65))
    }))
    .sort((a, b) => a.x - b.x)
    .map(({ x, y }) => x + ',' + y)
    .join(' ')
  return (
    <svg className="preset-curve" viewBox="0 0 46 22" aria-hidden="true">
      <path d="M1 11H45" stroke="currentColor" opacity=".24" />
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PresetBar({ p, en, set, saved }: EqualizerProps) {
  const label = en ? 'Equalizer presets' : '均衡器预设'
  const index = p.parametric ? -1 : graphicPreset(p.eq)
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i])
  const match =
    index < 0
      ? saved.find(
          ({ values: v }) =>
            p.parametric === v.parametric &&
            (p.parametric
              ? same(p.peaks, v.peaks) && same(p.centers, v.centers) && same(p.widths, v.widths)
              : same(p.eq, v.eq))
        )
      : undefined
  const locale = en ? 'en' : 'zh'
  const name = eqPresets[index]?.[locale] ?? match?.name ?? (en ? 'Custom' : '自定义')
  const load = (i: number) => set({ parametric: false, eq: [...eqPresets[i].gains] })
  const n = eqPresets.length
  const list = (
    <>
      {eqPresets.map((item, i) => (
        <Fragment key={item.id}>
          {(i === 0 || i === 16) && (
            <div className="menu-heading">
              {i === 0 ? (en ? 'Music styles' : '音乐风格') : en ? 'Listening needs' : '听感调节'}
            </div>
          )}
          <button type="button" role="menuitemradio" aria-checked={index === i} onClick={() => load(i)}>
            <PresetCurve gains={item.gains} />
            <span>{item[locale]}</span>
            {index === i && <Check size={16} />}
          </button>
        </Fragment>
      ))}
      {!!saved.length && <div className="menu-heading">{en ? 'Saved equalizers' : '已保存的均衡器'}</div>}
      {saved.map((item) => {
        const { parametric, eq, peaks, centers, widths } = item.values
        return (
          <button
            key={item.name}
            type="button"
            role="menuitemradio"
            aria-checked={item === match}
            onClick={() => set(parametric ? { parametric, peaks, centers, widths } : { parametric, eq })}
          >
            <PresetCurve gains={parametric ? peaks : eq} centers={parametric ? centers : undefined} />
            <span>{item.name}</span>
            {item === match && <Check size={16} />}
          </button>
        )
      })}
    </>
  )
  return (
    <SettingExplanation
      pref="eqPreset"
      title={label}
      en={en}
      action={
        <div className="preset-picker">
          <button
            aria-label={en ? 'Previous preset' : '上一个预设'}
            onClick={() => load(index < 0 ? n - 1 : (index + n - 1) % n)}
          >
            <ChevronLeft size={16} />
          </button>
          <MenuButton title={label} cls="current-eq" menuClass="preset-menu" content={list}>
            <PresetCurve
              gains={p.parametric ? p.peaks : p.eq}
              centers={p.parametric ? p.centers : undefined}
            />
            <span>{name}</span>
            <ChevronDown size={15} />
          </MenuButton>
          <button aria-label={en ? 'Next preset' : '下一个预设'} onClick={() => load((index + 1) % n)}>
            <ChevronRight size={16} />
          </button>
        </div>
      }
    />
  )
}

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
    // Keys and focus restoration can highlight a band the pointer never
    // entered. On pointer input follow the actual band, including captured drags.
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
