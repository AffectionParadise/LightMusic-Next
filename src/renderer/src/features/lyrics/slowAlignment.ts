import type { Track } from '../../../../shared/model'

const cell = 0.004
export const referenceByteLimit = 20 * 1024 * 1024
export const referenceDurationLimit = 360

export function referenceTrack(track: Track | undefined) {
  const path = (track as (Track & { path?: string }) | undefined)?.path
  if (!track || track.source || track.video || track.missing || track.unavailable || !path ||
    !/^[a-f0-9]{64}$/.test(track.id) || !/\.mp3$/i.test(track.filename ?? '') ||
    (track.bytes ?? 0) > referenceByteLimit || (track.channels ?? 0) > 2 || track.duration > referenceDurationLimit)
    return
  return track.id
}

export async function energyProfile(left: Float32Array, right: Float32Array, sampleRate: number, signal: AbortSignal) {
  const step = sampleRate * cell
  const levels = new Float32Array(Math.floor(left.length / step))
  for (let i = 0; i < levels.length; i++) {
    if (i % 4096 === 0) {
      signal.throwIfAborted()
      await new Promise<void>(resolve => setTimeout(resolve, 0))
    }
    const from = Math.round(i * step)
    const to = Math.round((i + 1) * step)
    let energy = 0
    for (let j = from; j < to; j++) energy += ((left[j] + right[j]) * 0.5) ** 2
    levels[i] = Math.log(Math.sqrt(energy / (to - from)) + 0.0001)
  }
  return levels
}

export function findAlignment(profile: Float32Array, at: Int32Array, energy: Float32Array, count: number) {
  const radius = 12
  const scores: number[] = []
  let peak = 0
  let best = 0
  for (let lag = -radius; lag <= radius; lag++) {
    let xy = 0, xx = 0, yy = 0, sx = 0, sy = 0, n = 0
    for (let i = 1; i < count - 1; i++) {
      const index = at[i] + lag
      const x = (energy[i - 1] + energy[i] + energy[i + 1]) / 3
      const y = (profile[index - 1] + 2 * profile[index] + profile[index + 1]) / 4
      if (!(y > -6.3 && x > -6.3)) continue
      sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y; n++
    }
    const a = xx - sx * sx / n
    const b = yy - sy * sy / n
    const score = n > count / 2 && a > n * 0.03 && b > n * 0.03
      ? (xy - sx * sy / n) / Math.sqrt(a * b) : 0
    scores.push(score)
    if (score > best) { best = score; peak = lag }
  }
  if (best < 0.58 || Math.abs(peak) === radius) return
  if (scores.some((value, index) => Math.abs(index - radius - peak) >= 5 && value > best - 0.05)) return
  return peak * cell
}

export function slowAlignment(profile: Float32Array, meter: AnalyserNode) {
  const ctx = meter.context
  const pcm = new Float32Array(meter.fftSize)
  const at = new Int32Array(Math.ceil(ctx.sampleRate * 2 / 128))
  const levels = new Float32Array(at.length)
  let count = 0, last = 0, rate = 0, shift = 0, target = 0, confirmed = 0
  let previous: number | undefined

  function reset() {
    count = last = shift = target = confirmed = 0
    previous = undefined
  }
  function read(time: number, speed: number) {
    const end = ctx.currentTime
    if (rate !== speed || end - last > 0.25 || last > end) reset()
    rate = speed
    if (last === end) return shift
    const elapsed = last ? end - last : 0
    last = end
    if (!elapsed) return shift
    const size = Math.min(pcm.length, Math.round(elapsed * ctx.sampleRate / 128) * 128)
    meter.getFloatTimeDomainData(pcm)
    if (ctx.currentTime !== end) return shift
    for (let i = pcm.length - size; i < pcm.length && count < at.length; i += 128) {
      let sum = 0
      for (let j = i; j < i + 128; j++) sum += pcm[j] ** 2
      at[count] = Math.floor((time - (pcm.length - i - 64) / ctx.sampleRate * speed) / cell)
      levels[count++] = Math.log(Math.sqrt(sum / 128) + 0.0001)
    }
    if (count === at.length) {
      const estimate = findAlignment(profile, at, levels, count)
      if (estimate !== undefined && previous !== undefined && Math.abs(estimate - previous) <= 0.016) {
        target = (previous + estimate) / 2
        confirmed = end
      }
      previous = estimate
      count = 0
    }
    if (end - confirmed > 10) target = 0
    const limit = elapsed * speed * 0.025
    shift += Math.min(limit, Math.max(-limit, target - shift))
    return shift
  }
  return { read, reset }
}
