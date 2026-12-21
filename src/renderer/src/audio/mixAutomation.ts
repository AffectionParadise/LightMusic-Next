import { mixFrame, type MixDecision } from '../../../core/autoMix'
import { clamp } from '../../../core/mixAnalysis'

// Fit the intercept after integrating the rate. Fitting unadjusted positions
// during a tempo glide makes real acceleration look like clock jitter.
export function deckClock() {
  const offsets = new Float64Array(16)
  let n = 0,
    cursor = 0,
    integrated = 0,
    prior = 0,
    stamp = -1,
    position = -1
  return (now: number, raw: number, rate: number) => {
    const dt = now - stamp
    if (stamp < 0 || dt < 0 || dt > 0.25 || Math.abs(raw - position - dt * prior) > 0.09) {
      integrated = raw
      n = cursor = 0
      position = raw
    } else integrated += dt * prior
    stamp = now
    prior = rate
    offsets[cursor] = raw - integrated
    cursor = (cursor + 1) % offsets.length
    n = Math.min(n + 1, offsets.length)
    let sum = 0,
      lo = Infinity,
      hi = -Infinity
    for (let i = 0; i < n; i++) {
      const x = offsets[i]
      sum += x
      lo = Math.min(x, lo)
      hi = Math.max(x, hi)
    }
    const fit = integrated + (n > 4 ? (sum - lo - hi) / (n - 2) : sum / n)
    position = Math.max(position, clamp(fit, raw - 0.024, raw + 0.024))
    return position
  }
}

// Compensate sustained phase error without chasing the quantisation of
// currentTime. Ease back into the planned speed before handing the deck off.
export function phaseCorrection(drift: number, remaining: number, native = false) {
  // At 1x a small correction can introduce more phase error than it
  // removes by switching from passthrough to pitch-preserving playback.
  const magnitude = Math.max(0, Math.abs(drift) - (native ? 0.018 : 0.006))
  return -Math.sign(drift) * Math.min(0.034, magnitude * 1.25) * clamp(remaining / 0.5, 0, 1)
}

// Chromium needs an additional buffer to preserve pitch when playbackRate
// differs from unity. Avoid pre-rolling a native-speed deck by that amount.
export function mixPreroll(rate: number, latency: number, seconds: number) {
  const pickup = rate === 1 ? Math.min(0.013, latency / 2 + 0.006) : Math.min(0.026, latency + 0.014)
  return Math.min(pickup, seconds * 0.03)
}

// Match the planner's dB-domain recovery, with zero slope at both ends.
export function releaseGain(gain: number, progress: number) {
  const t = clamp(progress, 0, 1)
  return gain ** (1 - t * t * (3 - 2 * t))
}

export function gainTargets(
  plan: MixDecision,
  elapsed: number,
  filtered: boolean,
  bass: boolean,
  tail: boolean
) {
  const t = clamp(elapsed / plan.seconds, 0, 1)
  const f = mixFrame(plan, t)
  const lead = plan.lead ?? 0
  const fade = clamp((elapsed - lead) / Math.max(0.001, plan.seconds - lead), 0, 1)
  const swap = clamp((elapsed - lead - plan.pivot * (plan.seconds - lead)) / 0.26 + 0.5, 0, 1)
  const wet = tail ? (filtered ? 0.24 : 0.36) * Math.sin(Math.PI * clamp((t - 0.42) / 0.58, 0, 1)) : 0
  return [
    f.out,
    f.into,
    wet,
    bass ? (filtered ? 15 * 60 ** fade : -24 * swap) : 0,
    bass ? (filtered ? 15 * 30 ** (1 - fade) : -24 * (1 - swap)) : 0,
    t
  ]
}

// Use cancellable ramps rather than overlapping value curves. AudioParam
// events remain sample scheduled even when renderer callbacks miss a frame.
export function mixAutomation(
  plan: MixDecision,
  params: Array<AudioParam | undefined>,
  filtered: boolean,
  bass: boolean,
  tail: boolean
) {
  let until = -1,
    expected = 0,
    stamp = -1
  const hold = (now: number) => {
    for (const param of params)
      if (param) {
        if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now)
        else {
          const value = param.value
          param.cancelScheduledValues(now)
          param.setValueAtTime(value, now)
        }
      }
    until = -1
  }
  function schedule(now: number, elapsed: number, rate: number) {
    const drift = Math.abs(elapsed - expected - (now - stamp) * rate)
    if (until > now + 0.1 && drift < 0.018) return
    const first = stamp < 0
    hold(now)
    expected = elapsed
    stamp = now
    const span = Math.min(0.32, Math.max(0.008, (plan.seconds - elapsed) / rate))
    const steps = Math.ceil(span / 0.008)
    for (let j = first && elapsed <= 0.01 ? 0 : 1; j <= steps; j++) {
      const dt = (span * j) / steps
      const frame = gainTargets(plan, elapsed + dt * rate, filtered, bass, tail)
      for (let k = 0; k < params.length; k++) {
        const param = params[k]
        if (!param) continue
        // Both stem processors share the same normalized timeline.
        const value = frame[Math.min(k, 5)]
        if (j === 0) param.setValueAtTime(value, now)
        else param.linearRampToValueAtTime(value, now + dt)
      }
    }
    until = now + span
  }
  return { schedule, hold }
}
