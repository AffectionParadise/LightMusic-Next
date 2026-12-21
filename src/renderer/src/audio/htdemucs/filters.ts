import { spectrum, clamp } from '../../../../core/mixAnalysis'
import type { MixDecision } from '../../../../core/autoMix'
export type NeuralRequest = {
  weights: Uint8Array
  pcm: [Int16Array, Int16Array]
  sampleRate: number
  plan: MixDecision
  vocals: boolean
  bass: boolean
}
export type NeuralPair = [Float32Array, Float32Array]

// Smooth source power over a short Hann window. Feed ratios (rather than
// fixed-phase PCM) to the live time-stretched decks, preserving their phase.
function powers(channels: Float32Array[][], pos: number) {
  const result = channels.map(() => new Float32Array(513))
  const fft = spectrum(1024)
  for (let k = 0; k < 4; k++)
    for (const channel of channels[k]) {
      fft.run(channel, pos - 512)
      for (let j = 0; j <= 512; j++) result[k][j] += fft.real[j] ** 2 + fft.imag[j] ** 2
    }
  return result
}
function activity(bins: Float32Array[]) {
  const energy = bins.map((row) => row.reduce((x, y) => x + y, 0))
  return energy[3] / (energy.reduce((x, y) => x + y, 0) + 1e-6)
}

// Real cepstrum -> causal minimum-phase FIR. Unity maps to an impulse,
// avoiding an extra STFT buffer delay when a transition starts or ends.
const taps = 128
function minimumPhase(logGain: Float32Array, out: Float32Array, offset: number) {
  const n = logGain.length,
    fft = spectrum(n)
  fft.run(logGain, 0, 1, false)
  out[offset] = Math.exp(fft.real[0] / n)
  for (let i = 1; i < taps; i++) {
    let sum = 0
    for (let j = 1; j <= i; j++) sum += j * fft.real[j] * out[offset + i - j]
    out[offset + i] = (2 * sum) / (n * i)
  }
  for (let i = 1; i < taps; i++) out[offset + i] *= 0.5 + 0.5 * Math.cos((Math.PI * i) / taps)
}
export function compileStems(req: NeuralRequest, audio: Float32Array[][][]) {
  const { plan, sampleRate } = req
  const { seconds, rate, pivot, lead = 0 } = plan
  const frames = Math.ceil(seconds * 50) + 1
  const pair: NeuralPair = [new Float32Array(frames * taps), new Float32Array(frames * taps)]
  const logGain = new Float32Array(512)
  let energy = 0
  let overlap = 0
  for (let f = 0; f < frames; f++) {
    const elapsed = f / 50
    const t = clamp((elapsed - lead) / Math.max(0.01, seconds - lead), 0, 1)
    const amounts = audio.map((lane, i) => powers(lane, Math.round(elapsed * 44100 * (i ? rate : 1))))
    const both = Math.min(...amounts.map(activity))
    const target = req.vocals ? clamp((both - 0.077) / 0.177, 0, 1) : 0
    overlap += (target - overlap) * (target > overlap ? 0.9 : 0.78)
    const exchange = clamp((t - pivot) * 7 + 0.5, 0, 1)
    const active = Math.min(1, t * 7, (1 - t) * 7)
    for (let side = 0; side < 2; side++) {
      const off = side ? 1 - exchange : exchange
      const cut = [off * 0.33, req.bass ? off * 0.72 : 0, 0.055, off * 0.94 * overlap]
      for (let k = 0; k <= 256; k++) {
        const center = Math.round(((k * sampleRate) / 44100) * 2)
        let sum = 1e-7,
          removed = 0,
          vocal = 0
        // A small neighbourhood reduces musical noise and tolerates decoder jitter.
        for (let j = Math.max(0, center - 2); j <= Math.min(512, center + 2); j++)
          for (let s = 0; s < 4; s++) {
            const e = amounts[side][s][j] * (3 - Math.abs(center - j))
            sum += e
            if (s === 3) vocal += e
            else removed += cut[s] * e
          }
        // A low-confidence voice estimate in a drum or backing bin is often bleed.
        removed += cut[3] * vocal * clamp((vocal / sum - 0.22) / 0.5, 0, 1)
        energy += sum - 1e-7
        logGain[k] = logGain[(512 - k) % 512] = Math.log(1 - (active * removed) / sum)
      }
      minimumPhase(logGain, pair[side], f * taps)
    }
  }
  if (!Number.isFinite(energy) || energy < 1e-5 || pair.some((row) => !row.every(Number.isFinite)))
    throw Error('Empty separation')
  return pair
}
