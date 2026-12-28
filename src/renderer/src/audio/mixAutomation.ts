import { mixFrame, type MixDecision } from '../../../core/autoMix'
import { clamp } from '../../../core/mixAnalysis'

// 速率积分后再拟合截距，避免将变速中的实际加速误判为时钟抖动。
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

// 补偿持续相位偏差，忽略当前时间量化误差，交接前平滑回到计划速度。
export function phaseCorrection(drift: number, remaining: number, native = false) {
  // 原速时微调可能触发保调变速，反而增加相位误差。
  const magnitude = Math.max(0, Math.abs(drift) - (native ? 0.018 : 0.006))
  return -Math.sign(drift) * Math.min(0.034, magnitude * 1.25) * clamp(remaining / 0.5, 0, 1)
}

// Chromium 非原速保调时需要额外缓冲，原速播放台无需提前这段时间。
export function mixPreroll(rate: number, latency: number, seconds: number) {
  const pickup = rate === 1 ? Math.min(0.013, latency / 2 + 0.006) : Math.min(0.026, latency + 0.014)
  return Math.min(pickup, seconds * 0.03)
}

// 与规划器的分贝恢复曲线一致，两端斜率为零。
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

// 使用可取消的渐变，避免曲线重叠。渲染回调掉帧时音频参数仍按采样调度。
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
        // 两个分轨处理器共用归一化时间轴。
        const value = frame[Math.min(k, 5)]
        if (j === 0) param.setValueAtTime(value, now)
        else param.linearRampToValueAtTime(value, now + dt)
      }
    }
    until = now + span
  }
  return { schedule, hold }
}
