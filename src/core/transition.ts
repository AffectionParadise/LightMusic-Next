export function transitionGains(x: number, power: boolean) {
  return power ? [Math.cos((x * Math.PI) / 2), Math.sin((x * Math.PI) / 2)] : [1 - x, x]
}

// Durations are media seconds. The requested overlap is wall-clock time.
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
