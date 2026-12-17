// Offline suggestions only. All windows are read in the worker at 48 kHz.
// Unstable rhythm, unpitched material and short excerpts yield no estimate.
export function estimateMusic(samples: Float32Array) {
  if (samples.length < 48000 * 4) return {}
  const n = Math.min(samples.length, 48000 * 90)
  const start = Math.floor((samples.length - n) / 2)
  const onset = new Float64Array(Math.floor(n / 480))
  let previous = 0
  for (let frame = 0; frame < onset.length; frame++) {
    let power = 0
    const i = start + frame * 480
    for (let j = i; j < i + 480; j++) power += samples[j] * samples[j]
    const level = Math.sqrt(power / 480)
    onset[frame] = Math.max(0, level - previous)
    previous = 0.65 * level + 0.35 * previous
  }
  let best = 0,
    lag = 0
  const energy = onset.reduce((s, v) => s + v * v, 0)
  if (energy > 1e-5)
    for (let delay = 30; delay <= 100; delay++) {
      let dot = 0
      for (let i = delay; i < onset.length; i++) dot += onset[i] * onset[i - delay]
      const corr = dot / energy
      if (corr > best) {
        best = corr
        lag = delay
      }
    }
  const bpm = best > 0.3 ? Math.round(6000 / lag) : undefined
  // Measure pitch classes with a bank of Goertzel filters. Windowed,
  // decimated probes avoid a full spectral transform of the entire song.
  const chroma = new Float64Array(12)
  const size = 2400
  const probes = Math.min(48, Math.floor(n / (size * 8)))
  const window = new Float64Array(size)
  for (let p = 0; p < probes; p++) {
    const pos = start + Math.floor((p * (n - size * 8)) / Math.max(1, probes - 1))
    for (let i = 0; i < size; i++) {
      let sum = 0
      for (let j = 0; j < 8; j++) sum += samples[pos + i * 8 + j]
      window[i] = (sum / 8) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)))
    }
    for (let note = 40; note < 88; note++) {
      const c = 2 * Math.cos((2 * Math.PI * 440 * Math.pow(2, (note - 69) / 12)) / 6000)
      let a = 0,
        b = 0
      for (let i = 0; i < size; i++) {
        const y = window[i] + a * c - b
        b = a
        a = y
      }
      chroma[note % 12] += Math.sqrt(Math.max(0, a * a + b * b - c * a * b))
    }
  }
  const total = chroma.reduce((s, x) => s + x)
  const pitches = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
  let musicalKey: string | undefined,
    score = 0
  if (total > 1e-4)
    for (let root = 0; root < 12; root++)
      for (const third of [3, 4]) {
        const tonic = chroma[root],
          med = chroma[(root + third) % 12],
          fifth = chroma[(root + 7) % 12]
        const strength = (tonic + med + fifth) / total
        if (strength > 0.43 && Math.min(tonic, med, fifth) / total > 0.055 && strength > score) {
          score = strength
          musicalKey = pitches[root] + (third === 3 ? 'm' : '')
        }
      }
  return { bpm, musicalKey }
}
