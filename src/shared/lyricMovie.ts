import type { Line } from '../core/lyrics'

export type MovieFormat = { width: number; height: number; fps: number; frames: number }
export const movieSizes = [
  [1280, 720],
  [1920, 1080],
  [720, 1280],
  [1080, 1920]
] as const
export const movieRates = [24, 30, 60]
export const movieSeconds = 6 * 3600
export const movieSampleRate = 48000
// 播放引擎打开曲目前常缺少时长，额外两秒仅作字幕拖尾，不能估算音频长度。
export function movieTimeline(duration: number, lines: Line[], offset: number) {
  if (duration > 0 && Number.isFinite(duration)) return { duration, estimated: false }
  const last = lines.findLast((line) => line.time >= 0 && line.text && line.kind !== 'instrumental')
  const end = last && Math.max(last.time, last.endTime ?? 0, last.words.at(-1)?.endTime ?? 0)
  return { duration: end === undefined ? 0 : Math.max(0, end - offset + 2), estimated: true }
}

// 旧请求携带底部 40% 区域，新请求只复制含文字的条带。
export const lyricBand = (height: number) => Math.ceil(height * 0.4)
export type MovieAudio = 'none' | 'track' | 'file'
export type MovieCodec = 'qtrle' | 'prores' | 'vp9'
export type MovieRequest =
  | {
      type: 'start'
      token: string
      format: MovieFormat
      session: number
      audio?: MovieAudio
      codec?: MovieCodec
      start?: number
    }
  | { type: 'append'; token: string; index: number; rgba: Uint8Array; top?: number; repeat?: number }
  | { type: 'audio'; token: string; session: number }
  | { type: 'probe' | 'probeProRes' | 'probeVp9' | 'cancel' | 'finish'; token: string }
export type MovieStatus =
  | 'ok'
  | 'error'
  | 'cancel'
  | 'local'
  | 'external'
  | 'unavailable'
  | 'short'
  | 'decode'
  | 'encoder'
  | 'space'
  | 'changed'
