export const spectrumTypes = [
  'ground',
  'above',
  'line',
  'curve',
  'hill',
  'wave',
  'mirrorHill',
  'mirrorWave'
] as const
export const spectrumNames = ['柱状', '悬浮柱', '折线', '曲线', '山峰', '波浪', '对称山峰', '对称波浪']
export const spectrumEnglish = [
  'Bars',
  'Floating',
  'Line',
  'Curve',
  'Peaks',
  'Wave',
  'Twin peaks',
  'Twin wave'
]
export function parseSpectrumId(value: unknown) {
  if (typeof value !== 'string' && typeof value !== 'number') return
  return spectrumTypes.find((id, i) => id === value || String(i) === String(value))
}
export function spectrumId(value: unknown) {
  return parseSpectrumId(value) ?? 'ground'
}
export const spectrumRates = [0, 30, 60, 90, 120, 144, 165, 180, 240]

// 0 follows the display. Accumulate deadlines instead of rounding an interval
// to a whole number of refreshes (e.g. 120 fps on a 144 Hz display).
export function nextFrame(now: number, due: number, fps: number) {
  if (!fps) return now
  const interval = 1000 / fps
  if (!due || now - due > interval * 3) return now + interval
  // Recover from a late callback on the next refresh, with no burst of catch-up frames.
  return Math.max(now, due + interval)
}

export const mel = (hz: number) => Math.log1p(hz / 700)
export function filters(upper = 10000, rate = 44100, fftSize = 1024) {
  const lo = mel(55)
  const span = mel(Math.min(rate / 2, upper)) - lo
  const pos = (i: number) => (700 * Math.expm1(lo + (span * i) / 97) * fftSize) / rate
  return Array.from({ length: 96 }, (_, i) => {
    const start = pos(i),
      mid = pos(i + 1),
      end = pos(i + 2)
    const points: [number, number][] = []
    let sum = 0
    for (let k = Math.ceil(start); k <= end; k++) {
      const w = Math.min((k - start) / (mid - start), (end - k) / (end - mid))
      if (w > 0) {
        points.push([k, w])
        sum += w
      }
    }
    if (!sum) points.push([Math.round(mid), 1])
    for (const p of points) p[1] /= sum || 1
    return points
  })
}
// Caller-owned scratch buffers keep the hot path allocation-free.
export function levels(
  groups: ReturnType<typeof filters>,
  bins: ArrayLike<number>,
  n: number,
  output: number[] = Array(n),
  bands = new Float32Array(groups.length)
) {
  for (let i = 0; i < groups.length; i++) {
    const points = groups[i]
    let energy = 0
    for (let j = 0; j < points.length; j++) {
      const point = points[j]
      energy += point[1] * (bins[point[0]] || 0) ** 2
    }
    bands[i] = Math.sqrt(energy) / 255
  }
  const width = bands.length / n
  for (let i = 0; i < n; i++) {
    const start = i * width,
      end = (i + 1) * width
    let s = 0
    for (let k = Math.floor(start); k < end; k++)
      s += (bands[k] || 0) * (Math.min(k + 1, end) - Math.max(k, start))
    output[i] = Math.max(0, Math.min(1, s / width))
  }
  return output
}

// Attack, release and peak hold are in seconds, independent of display Hz.
export function envelope(count: number) {
  const bars = new Float32Array(count)
  const peaks = new Float32Array(count)
  const hold = new Float32Array(count)
  function advance(target: ArrayLike<number>, dt: number, keepPeaks: boolean, response = 'balanced') {
    const speed = response === 'fast' ? 1.8 : response === 'smooth' ? 0.55 : 1
    const attack = 1 - Math.exp((-dt * speed) / 0.024)
    const release = 1 - Math.exp((-dt * speed) / 0.145)
    let maximum = 0
    for (let i = 0; i < count; i++) {
      const v = target[i]
      const value = bars[i] + (v - bars[i]) * (v > bars[i] ? attack : release)
      bars[i] = value
      if (keepPeaks && value < peaks[i]) {
        const fall = Math.max(0, dt - hold[i])
        hold[i] = Math.max(0, hold[i] - dt)
        peaks[i] = Math.max(value, peaks[i] - fall * 1.2)
      } else {
        hold[i] = 0.14
        peaks[i] = value
      }
      maximum = Math.max(maximum, peaks[i])
    }
    return maximum
  }
  return { bars, peaks, advance }
}
