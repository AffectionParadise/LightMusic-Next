export function transitionGains(x: number, power: boolean) {
  return power ? [Math.cos((x * Math.PI) / 2), Math.sin((x * Math.PI) / 2)] : [1 - x, x]
}

// 主进程确认队列条目期间，前一轨保持播放。
export const handoffConfirmationSeconds = 0.8
// AutoMix 可能只选不足一秒或保留专辑原切点，此时在后曲开始后给出清晰可读的提示。
export const autoMixCueSeconds = 2
export const crossfadeCueSeconds = 5

export function useOverlapCue(mode: string, plan: number, duration = plan, ready = duration) {
  if (mode === 'automix') return duration >= autoMixCueSeconds
  // 实际时长容许一个调度周期误差，仅当时已缓冲的淡变可计入等待确认的时长。
  const minimum = crossfadeCueSeconds - 0.1
  return mode === 'crossfade' && plan >= crossfadeCueSeconds &&
    (duration >= minimum || (ready >= minimum && ready - duration <= handoffConfirmationSeconds))
}

// 时长以媒体秒计，请求的重叠按实际时间计。
export function transitionDuration(
  mode: string,
  seconds: number,
  current: number,
  next: number,
  speed: number
) {
  if (
    (mode !== 'crossfade' && mode !== 'automix') ||
    ![seconds, current, next, speed].every((n) => Number.isFinite(n) && n > 0)
  )
    return 0
  return Math.min(seconds, Math.min(current, next) / (2 * speed))
}
