import { ambientBudget, ambientEnvelope } from '../../../core/ambientMotion'
import { readEnergy, silence, type SpectrumEnergy } from '../../../core/spectrumEnergy'
import { previewContext, shareSpectrum } from '../audio/spectrumBus'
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
  let subscription: ReturnType<typeof shareSpectrum>
  let retry = 0
  function release() {
    subscription?.close()
    subscription = undefined
    retry = 0
  }
  return {
    envelope,
    budget,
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
        if (subscription && !subscription.current()) release()
        if (!subscription && now >= retry) {
          // 图重建或设备不可用时退回时钟，避免每一帧重试创建分析节点。
          retry = now + 500
          subscription = shareSpectrum(session)
        }
        if (subscription) input = subscription.energy(now)
        else input = fallback.sample(now)
      } else if (subscription) release()
      envelope.advance(input, dt, tuning)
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
