import type { Local, State } from '../shared/model'
import { privateMode } from '../shared/playHistory'
import { contextSamples, windowSamples } from './foliaAnalysis'

export const rate = 44100
export const overlap = 2205
export const mixes = {
  original: [1, 1, 1, 1],
  backing: [1, 1, 1, 0],
  voice: [0, 0, 0, 1]
}
export type MixBlock = { offset: number; channels: Float32Array[][] }

export function stemEligibility(s: State, t?: Partial<Local>) {
  if (!t || t.source || t.video || t.noDownload || t.restricted || t.missing ||
      !Number.isFinite(t.duration) || t.duration! < 12 || t.duration! > 480 ||
      s.privateTrack || privateMode(s) || s.actualSource) return 'local'
  if (s.prefs.output !== 'browser' || s.prefs.transition !== 'normal' || s.prefs.speed !== 1 ||
      s.mePlayback || s.handoff || s.deferred || s.transitionFrom != null) return 'route'
  if (s.prefs.mixSuspend || !s.mixFiles?.[4]) return 'model'
}

export function blockPosition(i: number) {
  return Math.max(0, i * windowSamples - overlap) / rate
}

// A selection near a 3 s boundary can leave almost no audio after the first
// inference. Budget both calls plus the overlap before the first block ends.
export function firstMixWindow(position: number, count: number, inference?: number) {
  const lead = inference == null ? 0.16 : Math.min(6, 2 * inference + 0.35)
  return Math.min(Math.ceil(count / windowSamples) - 1, Math.floor((position + lead) * rate / windowSamples))
}

// An in-order block that arrives during the previous fade is still useful.
// Start inside the overlap and complete the fade when the preceding stem ends.
export function stemJoin(now: number, until: number, start: number) {
  if (!(Math.abs(start - until + overlap / rate) < 0.001 && until > now + 0.012)) return
  const from = Math.max(start, now + 0.01)
  return { from, fadeEnd: until }
}

// The residual preserves the input waveform at unity, including separation errors.
export function mixBlock(index: number, pcm: Int16Array, samples: number, count: number,
  stems: { left: Float32Array; right: Float32Array }[]): MixBlock {
  const before = index ? overlap : 0
  const start = contextSamples - before
  const size = Math.min(count - index * windowSamples, samples) + before
  if (size <= 0 || stems.length !== 3 || size > windowSamples + overlap) throw Error('Bad window')
  const channels = stems.map(s => [s.left.slice(start, start + size), s.right.slice(start, start + size)])
  const residual = [new Float32Array(size), new Float32Array(size)]
  for (let c = 0; c < 2; c++) {
    for (let i = 0; i < size; i++) {
      const value = pcm[2 * (start + i) + c] / 32768 - channels[0][c][i] - channels[1][c][i] - channels[2][c][i]
      if (!Number.isFinite(value) || Math.abs(value) > 16) throw Error('Invalid stems')
      residual[c][i] = value
    }
  }
  channels.splice(2, 0, residual)
  return { offset: blockPosition(index), channels }
}
