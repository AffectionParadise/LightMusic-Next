// Analysis stays in a worker. Times in persistent features are always media seconds.
export type Tempo = { bpm: number; confidence: number; bars: number[]; stable: boolean }
export type MixFeatures = {
  duration: number
  head: number
  tail: number
  level: number
  levels: number[]
  vocals: number[]
  sections: number[]
  key: number
  intro: Tempo
  outro: Tempo
  models: string[]
  beatProvider?: string
  beatTimes?: number[]
  downbeats?: number[]
  beatCoverage?: [number, number][]
  // One packed row per 100 ms in the analyzed boundary only.
  vocalMask?: { start: number; rows: string[] }
}

export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)

export function spectrum(size: number) {
  const real = new Float32Array(size),
    imag = new Float32Array(size)
  const reverse = new Uint16Array(size)
  const cos = new Float32Array(size),
    sin = new Float32Array(size)
  for (let i = 0; i < size; i++) {
    reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * (size >> 1))
    cos[i] = Math.cos((i * 2 * Math.PI) / size)
    sin[i] = -Math.sin((i * 2 * Math.PI) / size)
  }
  return {
    real,
    imag,
    run(data: Float32Array, offset: number, step = 1, window = true) {
      for (let i = 0; i < size; i++) {
        real[reverse[i]] = (data[offset + i * step] || 0) * (window ? 0.5 - 0.5 * cos[i] : 1)
      }
      imag.fill(0)
      for (let half = 1; half < size; half *= 2) {
        const stride = size / (half * 2)
        for (let i = 0; i < size; i += half * 2) {
          for (let j = i, w = 0; j < i + half; j++, w += stride) {
            const k = j + half,
              r = real[k] * cos[w] - imag[k] * sin[w],
              m = real[k] * sin[w] + imag[k] * cos[w]
            real[k] = real[j] - r
            imag[k] = imag[j] - m
            real[j] += r
            imag[j] += m
          }
        }
      }
    }
  }
}

// Regress the observed peaks on their beat index. A periodic click in one
// region must not make a free-time ending eligible for beat matching.
export function tempo(flux: number[], bass: number[], from: number, to: number, hz = 100): Tempo {
  const empty = { bpm: 0, confidence: 0, bars: [], stable: false }
  const first = Math.max(0, Math.floor(from * hz)),
    last = Math.min(flux.length, Math.floor(to * hz))
  if (last - first < 6 * hz) return empty
  const env = flux.slice(first, last)
  const avg = mean(env)
  let total = 0
  for (let i = 0; i < env.length; i++) {
    env[i] = Math.sqrt(Math.max(0, env[i] - avg * 0.8))
    total += env[i] ** 2
  }
  if (total < 1e-6) return empty
  function similarity(lag: number) {
    let v = 0,
      left = 0,
      right = 0
    for (let j = lag; j < env.length; j++) {
      v += env[j] * env[j - lag]
      left += env[j] ** 2
      right += env[j - lag] ** 2
    }
    return v / Math.max(1e-8, Math.sqrt(left * right))
  }
  let period = 0,
    best = 0
  for (let i = Math.round((hz * 60) / 185); i <= (hz * 60) / 70; i++) {
    const value =
      (similarity(i) + 0.45 * similarity(2 * i) + 0.2 * similarity(3 * i)) *
      (1 - 0.13 * Math.abs(Math.log2(i / (hz * 0.5))))
    if (value > best) {
      period = i
      best = value
    }
  }
  if (best < 0.13) return empty
  const peaks: number[] = []
  for (let j = 1; j < env.length - 1; j++)
    if (env[j] > 0 && env[j] >= env[j - 1] && env[j] > env[j + 1]) peaks.push(j)
  if (peaks.length < 8) return empty
  let phase = 0,
    strength = 0,
    step = period
  const weights = new Float64Array(Math.ceil(period) + 3)
  for (let k = -24; k <= 24; k++) {
    const p = period + k / 32
    weights.fill(0)
    for (const j of peaks) {
      const bin = Math.round(j % p) % Math.round(p)
      weights[bin] += env[j]
    }
    for (let j = 0; j < Math.round(p); j++) {
      const val =
        weights[j] +
        0.7 * (weights[(j + 1) % Math.round(p)] + weights[(j + Math.round(p) - 1) % Math.round(p)])
      if (val > strength) {
        strength = val
        phase = j
        step = p
      }
    }
  }
  let hits = 0,
    beats = 0
  const accents = [0, 0, 0, 0]
  const alternate = [0, 0]
  for (let j = phase; j < env.length; j += step, beats++) {
    let peak = 0
    for (let q = Math.round(j) - 2; q <= Math.round(j) + 2; q++) {
      peak = Math.max(peak, env[q] || 0)
      accents[beats % 4] += bass[first + q] || 0
    }
    alternate[beats % 2] += peak
    if (peak > 0) hits++
  }
  const bars: number[] = []
  // At double time the strongest bass accent can be a backbeat.
  // Use consistent broadband attacks to choose the odd/even pulse first.
  let downbeat = accents.indexOf(Math.max(...accents))
  if (step <= hz * 0.5 && Math.min(...alternate) < Math.max(...alternate) * 0.9) {
    const parity = alternate[1] > alternate[0] ? 1 : 0
    downbeat = accents[parity] > accents[parity + 2] ? parity : parity + 2
  }
  for (let j = phase + downbeat * step; j < env.length; j += 4 * step) bars.push((first + j) / hz)
  const confidence = clamp(best * 0.42 + (0.58 * hits) / beats, 0, 1)
  return { bpm: (60 * hz) / step, bars, confidence, stable: hits / beats >= 0.8 && confidence >= 0.55 }
}

// Camelot wheel, 0..11 minor / 12..23 major. -1 denotes insufficient evidence.
export function wheel(root: number, minor: boolean) {
  return (minor ? 0 : 12) + ((root * 7 + (minor ? 4 : 7)) % 12)
}
function keyFromChroma(chroma: number[]) {
  const profiles = [
    [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
  ]
  let best = 0.48,
    key = -1
  for (const [mode, profile] of profiles.entries()) {
    const a = mean(chroma),
      b = mean(profile)
    for (let i = 0; i < 12; i++) {
      let sum = 0,
        x = 0,
        y = 0
      for (let j = 0; j < 12; j++) {
        const l = chroma[(j + i) % 12] - a,
          r = profile[j] - b
        sum += l * r
        x += l * l
        y += r * r
      }
      const score = sum / Math.sqrt(x * y)
      if (score > best) {
        best = score
        key = wheel(i, !!mode)
      }
    }
  }
  return key
}

export function loudness(levels: number[]) {
  const linear = levels.filter((x) => x > -70).map((x) => 10 ** (x / 10))
  const threshold = mean(linear) / 10
  return 10 * Math.log10(Math.max(1e-9, mean(linear.filter((x) => x >= threshold))))
}

export function analyzeMix(data: Float32Array, rate: number): MixFeatures {
  const duration = data.length / rate
  const size = 2048,
    fft = spectrum(size),
    before = new Float32Array(size / 2)
  const chroma = Array<number>(12).fill(0)
  const flux: number[] = [],
    bass: number[] = [],
    levels: number[] = [],
    vocals: number[] = [],
    colors: number[] = []
  // 100 Hz onset envelope, 10 Hz power and spectral envelopes.
  for (let i = 0; i < duration * 100; i++) {
    const start = Math.round((i * rate) / 100)
    if (i % 10 === 0) {
      let energy = 0
      const stop = Math.min(data.length, start + Math.round(rate / 10))
      for (let j = start; j < stop; j++) energy += data[j] ** 2
      levels.push(10 * Math.log10(1e-9 + energy / Math.max(1, stop - start)))
    }
    // Compute onsets only around the two transition regions. Keep the
    // lower-rate spectrum for key, sections and energy over the full track.
    if (i > 6500 && i < (duration - 65) * 100 && i % 10 !== 5) {
      flux.push(0)
      bass.push(0)
      continue
    }
    fft.run(data, start - size / 2)
    let onset = 0,
      low = 0,
      total = 0,
      mids = 0,
      high = 0
    for (let j = 3; j < size / 2; j++) {
      const f = (rate * j) / size
      const power = fft.real[j] ** 2 + fft.imag[j] ** 2
      const val = Math.log1p(power)
      const diff = Math.max(0, val - before[j])
      before[j] = val
      onset += diff
      if (f < 180) low += diff
      if (i % 10 !== 5) continue
      total += power
      if (f > 240 && f < 3400) mids += power
      if (f > 4500) high += power
      if (f >= 70 && f < 1800 && power > 0.2)
        chroma[(Math.round(69 + 12 * Math.log2(f / 440)) + 12) % 12] += Math.sqrt(power)
    }
    flux.push(onset + low * 3)
    bass.push(low)
    if (i % 10 === 5) {
      const ratio = mids / (total + 1e-6)
      // This is only a weak vocal prior. Timed lyrics or separated stems supersede it.
      vocals.push(levels[levels.length - 1] > -46 && ratio > 0.54 && high < total * 0.12 ? 0.38 : 0)
      colors.push(ratio + (2 * high) / (total + 1e-6))
    }
  }
  const level = loudness(levels)
  const audible = (x: number) => x > Math.max(-60, level - 27)
  const head = Math.max(0, levels.findIndex(audible) / 10)
  let tail = levels.length
  while (tail > 0 && !audible(levels[tail - 1])) tail--
  const end = Math.min(duration, tail / 10)
  const sections: number[] = []
  for (let j = 20; j < colors.length - 20; j += 5) {
    const change = (xs: number[]) => Math.abs(mean(xs.slice(j - 20, j)) - mean(xs.slice(j, j + 20)))
    if (change(levels) + change(colors) * 14 > 6 && j / 10 - (sections.at(-1) ?? 0) >= 3)
      sections.push(j / 10)
  }
  return {
    duration,
    level,
    levels,
    vocals,
    sections,
    key: keyFromChroma(chroma),
    head,
    tail: end,
    models: [],
    intro: tempo(flux, bass, head, Math.min(end, head + 48)),
    outro: tempo(flux, bass, Math.max(head, end - 48), end)
  }
}
