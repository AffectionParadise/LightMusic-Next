import { beatOnset } from '../core/spectrumBeat'
import type { FoliaFeatures } from '../shared/foliaAnalysis'

type Sample = {
  session: number
  time: number
  sent: number
  speed: number
  paused: boolean
  buffering: boolean
}

export const predictionLimit = 0.35

// 播放状态只表达意图。设备繁忙时可能只更新时间戳，仅在媒体时钟连续前进时外推。
export function canPredict(previous: Sample | undefined, sample: Sample) {
  if (
    !previous ||
    previous.session !== sample.session ||
    previous.paused ||
    sample.paused ||
    sample.buffering
  )
    return false
  const elapsed = (sample.sent - previous.sent) / 1000
  const step = (sample.time - previous.time) / sample.speed
  // 容许一个上报周期（40 毫秒）的调度抖动。跳转后保持精确位置，直至新采样确认前进。
  return elapsed >= 0 && step > 0 && step <= Math.min(predictionLimit, elapsed + 0.04)
}

// 保留旧舞台工具的 0 至 180 量程，背景和舞台共用同一拍点查询。
export function beatLevel(beats: number[], time: number, cursor: { index: number }, coverage?: FoliaFeatures['coverage']) {
  return 180 * (beatOnset(beats, time, coverage, cursor) ?? 0)
}

// 舞台同时接收媒体消息和动画帧，按实际间隔平滑，不能因消息密集而加速。卡顿后不补播。
export function stagePulse() {
  let last = -1, value = 0, session = -1
  const cursor = { index: -1 }
  return (now: number, token: number, time: number, features?: FoliaFeatures) => {
    const gap = now - last
    if (session !== token || gap > 120 || gap < 0) {
      session = token
      value = 0
      cursor.index = -1
      last = now
      return 0
    }
    last = now
    const target = features ? beatLevel(features.beatTimes, time, cursor, features.coverage) / 180 : 0
    value += (target - value) * (1 - Math.exp(-gap / (target > value ? 55 : 140)))
    if (value < 0.001) value = 0
    return value
  }
}
