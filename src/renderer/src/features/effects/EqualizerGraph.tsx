import { useEffect, useId, useMemo, useRef, type PointerEvent } from 'react'
import { frequencies, type Prefs } from '../../../../shared/model'
import { engine } from '../../audio/dsp'

const x = (hz: number) => 32 + (420 * Math.log10(hz / 20)) / 3
export function hz(n: number) {
  return n < 1000 ? String(n) : +(n / 1000).toFixed(1) + 'k'
}
function db(n: number) {
  return (n > 0 ? '+' : '') + n
}

// 按播放链的峰值滤波配置测量，不向当前会话接入节点或改变自动控制。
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

// 分析器返回相对频谱幅度。柱条使用独立基线，不借用均衡增益轴或另接音频。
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
export function Graph({ p, active, en, bins, mark, adjust }: GraphProps) {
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
