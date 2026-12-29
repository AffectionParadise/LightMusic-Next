import type { MixBlock } from '../shared/foliaAnalysis'
export type { MixBlock } from '../shared/foliaAnalysis'
import type { Local, State } from '../shared/model'
import { privateMode } from '../shared/playHistory'
import { contextSamples, windowSamples } from './foliaAnalysis'

export const maxStemDuration = 1200
export const rate = 44100
export const overlap = 2205
export const mixes = {
  original: [1, 1, 1, 1],
  backing: [1, 1, 1, 0],
  voice: [0, 0, 0, 1]
}

export function stemEligibility(s: State, t?: Partial<Local>) {
  if (!t || t.source || t.video || t.noDownload || t.restricted || t.missing ||
      !Number.isFinite(t.duration) || t.duration! < 12 || t.duration! > maxStemDuration ||
      s.privateTrack || privateMode(s) || s.actualSource) return 'local'
  if (s.prefs.output !== 'browser' || s.prefs.transition !== 'normal' || s.prefs.speed !== 1 ||
      s.mePlayback || s.handoff || s.deferred || s.transitionFrom != null) return 'route'
  if (s.prefs.mixSuspend || !s.mixFiles?.[4]) return 'model'
}

export function blockPosition(i: number, shift = 0) {
  return (Math.max(0, i * windowSamples - overlap) + shift) / rate
}

// 调整 CPU 分块起点，让首次衔接前能完成两次推理，避免为固定边界多等近三秒。
export function nativeStart(position: number, count: number, seconds: number) {
  const lead = Math.min(6, 2 * seconds + 0.35)
  const delay = Math.max(0, lead - (windowSamples - overlap) / rate)
  let frame = Math.min(Math.max(0, count - windowSamples), Math.ceil((position + delay) * rate))
  // 末个完整窗口后剩余几毫秒也要处理。
  const tail = (count - frame) % windowSamples
  if (tail && tail < 0.12 * rate) frame += tail
  return { index: Math.floor(frame / windowSamples), shift: frame % windowSamples }
}

// 选点接近 3 秒边界时，首次推理后可用音频极短。首块结束前须为两次调用及重叠留足时间。
export function firstMixWindow(position: number, count: number, inference?: number) {
  const lead = inference == null ? 0.16 : Math.min(6, 2 * inference + 0.35)
  return Math.min(Math.ceil(count / windowSamples) - 1, Math.floor((position + lead) * rate / windowSamples))
}

// 前次淡出期间按序到达的音频块仍可用，从重叠区内开始，在前一分轨结束时完成淡变。
export function stemJoin(now: number, until: number, start: number) {
  if (!(Math.abs(start - until + overlap / rate) < 0.001 && until > now + 0.012)) return
  const from = Math.max(start, now + 0.01)
  return { from, fadeEnd: until }
}

// 单位增益下残差保留输入波形，包括分离误差。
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
