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

// 跳转可能跨越整首歌，普通帧仍须保持常数时间开销。
export function beatLevel(beats: number[], time: number, cursor: { index: number }) {
  let i = cursor.index
  if (i < 0 || i >= beats.length || beats[i] > time || beats[i + 1] <= time) {
    let low = 0
    let high = beats.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (beats[mid] <= time) low = mid + 1
      else high = mid
    }
    cursor.index = i = low - 1
  }
  const age = time - beats[i]
  return age >= 0 && age < 0.22 ? 180 * (1 - age / 0.22) : 0
}
