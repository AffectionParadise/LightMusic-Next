import { ambientBudget, ambientEnvelope } from '../../../core/ambientMotion'
import { readEnergy, silence, type SpectrumEnergy } from '../../../core/spectrumEnergy'
import { previewContext } from '../audio/spectrumBus'
import { spectrumFrameScheduler } from '../audio/spectrumFrameScheduler'
import type { Settings } from './artwork'

export type Meter = (bands?: Readonly<SpectrumEnergy>) => void

// 跨窗口只消费已有时钟。独立壁纸没有主窗口的音频图，不为它增设逐帧通信。
export function clockEnergy() {
  let received = -Infinity
  let samples: number[] | undefined
  let frequency = 44100
  const frame = silence()
  return {
    update(bins: number[] | undefined, rate: number | undefined, now: number) {
      received = bins?.length ? now : -Infinity
      samples = bins
      frequency = rate ?? previewContext()?.sampleRate ?? 44100
    },
    sample(now: number) {
      if (now - received >= 350) return
      if (samples) {
        readEnergy(frame, samples, frequency)
        samples = undefined
      }
      return frame
    }
  }
}

export function ambientLink(session: number, fps: number, save: boolean) {
  const envelope = ambientEnvelope()
  const budget = ambientBudget(fps, save)
  let subscription: ReturnType<typeof spectrumFrameScheduler.subscribe> | undefined
  let live = false
  function release() {
    subscription?.close()
    subscription = undefined
    live = false
  }
  function ensureSubscription() {
    subscription ??= spectrumFrameScheduler.subscribe(
      // 背景预算最高为 30 帧，避免只因设置允许 60 帧就把 FFT 读取翻倍。
      () => ({ session, playing: live, paused: !live, fps: Math.min(30, fps) }),
      () => {}
    )
    return subscription
  }
  return {
    envelope,
    budget,
    setSession(next: number) {
      if (session === next) return
      // 旧会话不再提供数据，保留当前光照和缩放，让包络平滑趋向新信号。
      release()
      session = next
    },
    reset() {
      release()
      envelope.reset()
    },
    sample(
      now: number,
      dt: number,
      playing: boolean,
      tuning: Settings,
      fallback: ReturnType<typeof clockEnergy>
    ) {
      let input: Readonly<SpectrumEnergy> | undefined
      if (playing && tuning.linkAmount > 0) {
        live = true
        // 调度器只在窗口内保留一份分析器和一份频谱快照，当前调用负责首帧即时取样。
        const frame = ensureSubscription().sample(now)
        if (frame?.source === 'live' && frame.session === session) input = frame.energy
        else input = fallback.sample(now)
      } else if (subscription) release()
      envelope.advance(input, dt, tuning)
      // 包络的余量只用于缩放和边光的退场，静音、定位和暂停时不能继续推进纹理。
      return (input?.bass ?? 0) > 0
    }
  }
}

// 两片渐变只在画布尺寸或调色板变化时建立。色光收在边缘，不给歌词区叠加整屏白光。
export function ambientLights(g: CanvasRenderingContext2D, accent: string, width: number, height: number) {
  const radius = Math.max(width, height) * 0.66
  function edge(x: number, y: number) {
    const glow = g.createRadialGradient(width * x, height * y, 0, width * x, height * y, radius)
    glow.addColorStop(0, accent)
    glow.addColorStop(1, 'transparent')
    return glow
  }
  const low = edge(0.08, 0.94)
  const high = edge(0.95, 0.05)
  return (gain: number, { bass, body, air }: SpectrumEnergy) => {
    const left = gain * (0.19 * bass + 0.07 * body)
    const right = gain * (0.12 * body + 0.1 * air)
    if (left > 0.001) {
      g.globalAlpha = left
      g.fillStyle = low
      g.fillRect(0, 0, width, height)
    }
    if (right > 0.001) {
      g.globalAlpha = right
      g.fillStyle = high
      g.fillRect(0, 0, width, height)
    }
    g.globalAlpha = 1
  }
}
