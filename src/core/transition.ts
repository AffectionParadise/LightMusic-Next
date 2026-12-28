export function transitionGains(x: number, power: boolean) {
  return power ? [Math.cos((x * Math.PI) / 2), Math.sin((x * Math.PI) / 2)] : [1 - x, x]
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
