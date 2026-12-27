import type { MixFeatures } from './mixAnalysis'

export type DrumHit = { time: number; kind: 'kick' | 'snare' | 'hat'; strength: number }
export type FoliaFeatures = {
  beatTimes: number[]
  downbeats?: number[]
  provider?: string
  drums?: DrumHit[]
  vocals?: { start: number; levels: number[] }
  coverage?: [number, number][]
}
export type FoliaScan = {
  session: number
  status: 'waiting' | 'checking' | 'uncached' | 'analyzing' | 'ready' | 'missing' | 'unsupported' | 'failed' | 'partial'
  cached?: boolean
  data?: FoliaFeatures
  job?: string
  device?: 'webgpu' | 'mnn' | 'fallback'
}
export type StemInput = { weights?: Uint8Array; pcm: Int16Array; samples: number }
export type StemSummary = { drums: DrumHit[]; voice: number[] }

export function mixSnapshot(f: MixFeatures, whole = false): FoliaFeatures | undefined {
  const clean = (values: number[] = []) => values.filter(t => Number.isFinite(t) && t >= 0 && t < f.duration)
    .slice(0, 12000).sort((a, b) => a - b)
  const beatTimes = clean(f.beatTimes)
  const downbeats = clean(f.downbeats)
  const mask = f.models.includes('MDX-Net') && f.vocalMask
  const levels = mask ? Array.from(mask.rows, (row, i) => {
    const level = f.vocals[mask.start + i]
    return row && Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0
  }) : []
  if (!beatTimes.length && !levels.length) return
  return {
    beatTimes, provider: f.beatProvider || undefined,
    ...(downbeats.length && { downbeats }),
    ...(mask && levels.length && { vocals: { start: mask.start / 10, levels } }),
    ...(f.beatCoverage?.length && { coverage: f.beatCoverage }),
    ...(whole && beatTimes.length && { coverage: [[0, f.duration] as [number, number]] })
  }
}

// 3.0 s per window. Discard overlapping context to avoid duplicate onsets at seams.
export const windowSamples = 132300
export const contextSamples = 19866
export const stemSamples = windowSamples + contextSamples * 2
export function stemWindow(pcm: Int16Array, start: number): StemInput {
  const count = pcm.length / 2
  const samples = Math.min(windowSamples, count - start)
  if (samples <= 0) throw Error('Window out of range')
  const left = start - contextSamples
  if (left >= 0 && left + stemSamples <= count) {
    // A slice gives IPC a bounded backing buffer, not the full recording.
    return { samples, pcm: pcm.slice(left * 2, (left + stemSamples) * 2) }
  }
  const out = new Int16Array(stemSamples * 2)
  for (let i = 0; i < stemSamples; i++) {
    const pos = Math.abs(start + i - contextSamples) % (count * 2)
    const index = 2 * (pos < count ? pos : 2 * count - 1 - pos)
    out[2 * i] = pcm[index]
    out[2 * i + 1] = pcm[index + 1]
  }
  return { samples, pcm: out }
}

// Classify transient energy only on the isolated drum stem. No microphone or mix FFT fallback.
export function summarizeStems(drums: Float32Array, voice: Float32Array, samples: number): StemSummary {
  const result: StemSummary = { drums: [], voice: [] }
  const bands = ['kick', 'snare', 'hat'] as const
  const history = [0, 0, 0], last = [-10, -10, -10]
  let low = 0, mid = 0, vocal = 0
  for (let frame = -10; frame * 441 < samples; frame++) {
    const energy = [0, 0, 0]
    const end = Math.min((frame + 1) * 441, samples)
    for (let i = frame * 441; i < end; i++) {
      const j = i + contextSamples, x = drums[j]
      low += 0.024 * (x - low)
      mid += 0.38 * (x - mid)
      energy[0] += low * low
      energy[1] += (mid - low) ** 2
      energy[2] += (x - mid) ** 2
      if (i >= 0) vocal += voice[j] ** 2
    }
    if (frame >= 0 && (frame % 10 === 9 || end === samples)) {
      result.voice.push(Math.min(1, Math.sqrt(vocal / ((end - 1) % 4410 + 1)) * 5))
      vocal = 0
    }
    const band = energy.indexOf(Math.max(...energy))
    if (frame >= 0 && frame - last[band] >= 6 && energy[band] > Math.max(0.012, history[band] * 3.5)) {
      result.drums.push({ time: frame / 100, kind: bands[band], strength: Math.min(1, Math.sqrt(energy[band] / 441) * 8) })
      last[band] = frame
    }
    for (let k = 0; k < 3; k++) history[k] = history[k] * 0.8 + energy[k] * 0.2
  }
  return result
}

// Shared weights still require private working memory for each in-flight window.
// Reserve 4 GiB for the rest of the app and OS, then budget 1 GiB per lane.
export function nativeStemPlan(frames: number, cpus: number, availableBytes: number) {
  const threads = Math.max(1, Math.min(4, Math.floor(cpus / 2)))
  const memoryLanes = Math.floor(availableBytes / 1024 ** 3) - 4
  if (frames >= 30 * windowSamples && threads >= 3 && memoryLanes >= 2)
    return { instances: Math.min(threads, memoryLanes), threads: 1 }
  return { instances: 1, threads }
}

// Collect only contiguous, validated windows. Interrupted scans must never look complete.
export class NativeStemCollector {
  private offset = 0
  private drums: DrumHit[] = []
  private levels: number[] = []

  constructor(private readonly samples: number) {}

  append(message: unknown) {
    if (!message || typeof message !== 'object' || !('start' in message) || !('summary' in message) ||
        this.offset >= this.samples || message.start !== this.offset) return false
    const count = Math.min(windowSamples, this.samples - this.offset)
    if (!validSummary(message.summary, count)) return false
    this.levels.push(...message.summary.voice)
    for (const hit of message.summary.drums) this.drums.push({ ...hit, time: hit.time + this.offset / 44100 })
    this.offset += count
    return true
  }

  complete(): FoliaFeatures | undefined {
    if (!this.samples || this.offset !== this.samples) return
    return { beatTimes: [], drums: this.drums, vocals: { start: 0, levels: this.levels } }
  }
}

export function validSummary(value: unknown, samples: number): value is StemSummary {
  const result = value as StemSummary
  const level = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1
  return !!result && Array.isArray(result.voice) && result.voice.length === Math.ceil(samples / 4410) &&
    result.voice.every(level) && Array.isArray(result.drums) && result.drums.length <= 160 &&
    result.drums.every((d, i, list) => d && Number.isFinite(d.time) && d.time >= 0 && d.time < samples / 44100 &&
      (!i || d.time > list[i - 1].time) && ['kick', 'snare', 'hat'].includes(d.kind) && level(d.strength))
}
