import { ambientBudget, ambientEnvelope } from '../../../core/ambientMotion'
import type { FoliaFeatures } from '../../../shared/foliaAnalysis'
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

export function ambientLink(session: number, fps: number, save: boolean, preview = false) {
  const envelope = ambientEnvelope()
  const budget = ambientBudget(fps, save)
  let subscription: ReturnType<typeof spectrumFrameScheduler.subscribe> | undefined
  let live = false
  let analysis: FoliaFeatures | undefined
  let enhanced = false
  function release() {
    subscription?.close()
    subscription = undefined
    live = false
    analysis = undefined
    enhanced = false
  }
  function ensureSubscription() {
    subscription ??= spectrumFrameScheduler.subscribe(
      // 背景只在要绘制的时隙取样，不为无接收者的推送再开一条动画循环。
      () => ({ session, playing: live, paused: !live, fps: Math.min(30, fps), analysis })
    )
    return subscription
  }
  return {
    envelope,
    budget,
    get enhanced() { return enhanced },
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
      fallback: ReturnType<typeof clockEnergy>,
      features?: FoliaFeatures
    ) {
      let input: Readonly<SpectrumEnergy> | undefined
      let onset: number | undefined
      if (preview && playing && tuning.linkAmount > 0) {
        // 预览使用主画面的只读快照，单独打开时使用已有的播放时钟。
        input = spectrumFrameScheduler.preview(session, now)?.energy ?? fallback.sample(now)
      } else if (playing && tuning.linkAmount > 0) {
        live = true
        analysis = save ? undefined : features
        // 调度器只在窗口内保留一份分析器和一份频谱快照，当前调用负责首帧即时取样。
        const frame = ensureSubscription().sample(now)
        if (frame?.source === 'live' && frame.session === session) {
          input = frame.energy
          // 同屏场景可以共用频段，是否应用起音仍由本场景决定。
          if (analysis && !frame.degraded) onset = frame.onset
        } else input = fallback.sample(now)
      } else if (subscription) release()
      enhanced = onset !== undefined
      envelope.advance(input, dt, tuning, onset)
      // 包络的余量只用于缩放和边光的退场，静音、定位和暂停时不能继续推进纹理。
      return (input?.bass ?? 0) > 0
    }
  }
}

// 两片渐变只在画布尺寸或调色板变化时建立。色光收在边缘，不给歌词区叠加整屏白光。
export function ambientLights(g: CanvasRenderingContext2D, accent: string, width: number, height: number) {
  const radius = Math.max(width, height) * 0.46
  function edge(x: number, y: number) {
    const glow = g.createRadialGradient(width * x, height * y, 0, width * x, height * y, radius)
    glow.addColorStop(0, accent)
    glow.addColorStop(0.18, accent)
    // 导入的主题可能带透明度，仅替换渐变终点的透明度，保留起点和中段原色。
    glow.addColorStop(1, accent.slice(0, 7) + '00')
    return glow
  }
  const low = edge(0.11, 0.85)
  const high = edge(0.89, 0.15)
  return (gain: number, { bass, body, air }: SpectrumEnergy) => {
    const left = gain * (0.42 * bass + 0.1 * body)
    const right = gain * (0.2 * body + 0.24 * air)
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
