// A short clip loops against the music clock, including direct seeks across
// the loop boundary. Ordinary frame jitter must not turn into repeated seeks.
export function videoCue(time: number, duration: number, current: number, playing: boolean) {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) return
  const target = Math.max(0, time) % duration
  const drift = Math.abs(current - target)
  const error = playing && current <= duration ? Math.min(drift, duration - drift) : drift
  return error > (playing ? 0.16 : 0.01) ? target : undefined
}
