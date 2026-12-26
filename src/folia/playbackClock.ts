type Sample = {
  session: number
  time: number
  sent: number
  speed: number
  paused: boolean
  buffering: boolean
}

export const predictionLimit = 0.35

// Playing expresses intent. A busy endpoint can keep sending the same media
// position with new timestamps. Only extrapolate a continuous, advancing clock.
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
  // Allow one 40 ms reporting interval for scheduling jitter. A seek is an
  // exact anchor until the next media sample confirms motion in the new range.
  return elapsed >= 0 && step > 0 && step <= Math.min(predictionLimit, elapsed + 0.04)
}

// A seek can move across the whole song. Keep ordinary frames constant time.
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
