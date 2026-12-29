import type { advanced } from '../shared/appearance'
import { silence, type SpectrumEnergy } from './spectrumEnergy'
import { weightedBass } from './spectrumBeat'

type Tuning = Pick<typeof advanced, 'linkStyle' | 'linkAmount' | 'linkResponse'>
// 单位为秒。高频只参与边缘柔光，单次峰值不直接控制亮度。
const timing = {
  smooth: { attack: 0.21, release: 0.58, rise: 1.6 },
  balanced: { attack: 0.105, release: 0.39, rise: 2.8 },
  fast: { attack: 0.065, release: 0.29, rise: 4 }
}

function follow(value: number, target: number, dt: number, tau: number, rate: number) {
  const difference = target - value
  if (Math.abs(difference) < 0.001) return target
  const delta = difference * (1 - Math.exp(-dt / tau))
  return value + Math.max(-rate * dt, Math.min(rate * dt, delta))
}

export function ambientEnvelope() {
  const bands = silence()
  let gain = 0
  let lighting = 0
  let movement = 0
  return {
    bands,
    get light() {
      return gain * lighting
    },
    get motion() {
      return gain * movement * bands.bass
    },
    get active() {
      return bands.bass + bands.body + bands.air > 0 && gain > 0
    },
    reset() {
      bands.bass = bands.body = bands.air = gain = lighting = movement = 0
    },
    advance(input: Readonly<SpectrumEnergy> | undefined, delta: number, tuning: Tuning, onset?: number) {
      // 后台恢复和长帧不补播。按真实时间平滑，既不依赖刷新率，也不给尖峰机会跨越整个量程。
      const dt = Math.min(0.09, Math.max(0, delta))
      const { attack, release, rise } = timing[tuning.linkResponse] ?? timing.balanced
      const amount = Math.min(1, Math.max(0, tuning.linkAmount / 100))
      gain = follow(gain, amount, dt, 0.14, 3)
      lighting = follow(lighting, tuning.linkStyle === 'pulse' ? 0 : 1, dt, 0.15, 4)
      movement = follow(movement, tuning.linkStyle === 'glow' ? 0 : 1, dt, 0.15, 4)
      const bass = weightedBass(input?.bass ?? 0, onset)
      const body = input?.body ?? 0
      const air = input?.air ?? 0
      bands.bass = follow(bands.bass, bass, dt, bass > bands.bass ? attack : release, rise)
      bands.body = follow(bands.body, body, dt, body > bands.body ? attack * 1.4 : release, rise * 0.8)
      bands.air = follow(bands.air, air, dt, air > bands.air ? attack * 2 : release, rise * 0.55)
    }
  }
}

// 同一窗口的画布按 rAF 的公共时间戳选帧，避免两个挂载时刻不同的消费者长期错开 FFT。
// 跳过已经错过的时隙，迟到的绘制与下一次提交之间至少留出半帧左右的间隔。
export function ambientFrameDue(now: number, last: number, interval: number) {
  if (!last) return true
  if (now - last < interval * 0.45) return false
  return Math.floor((now + 0.5) / interval) > Math.floor((last + 0.5) / interval)
}

// 观察连续超出帧预算的情况，避免单次切歌引发降档，恢复前留出迟滞时间。
export function ambientBudget(fps: number, save: boolean) {
  const normal = 1000 / Math.min(save ? 12 : 30, fps)
  const low = Math.max(normal, 1000 / 15)
  let misses = 0
  let reducedUntil = 0
  return (now: number, elapsed: number, frameGap = 0) => {
    if (normal === low) return normal
    // 降档后绘制间隔包含主动跳过的帧。用相邻回调区分限帧和持续阻塞，
    // 否则每帧耗时 70 毫秒时会每隔 2.5 秒误升档，再立刻退回。
    const interval = reducedUntil ? low : normal
    if (elapsed > interval * 1.7 || (elapsed > 0 && frameGap > normal * 1.7)) {
      if (++misses >= 3) {
        reducedUntil = now + 2500
        misses = 0
      }
    } else {
      misses = Math.max(0, misses - 1)
      if (now >= reducedUntil && !misses) reducedUntil = 0
    }
    return reducedUntil ? low : normal
  }
}
