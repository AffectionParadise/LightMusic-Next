/** 频谱对外使用的五个归一化频段。数值范围为 0 到 1。 */
export type SpectrumBands = {
  bass: number
  lowMid: number
  mid: number
  vocal: number
  treble: number
}

/** 旧背景和光效继续使用的三频段兼容字段。 */
export type SpectrumLegacyEnergy = {
  bass: number
  body: number
  air: number
}

export type SpectrumFrameSource = 'live' | 'preview' | 'fallback' | 'silent'

/**
 * 窗口内共享的一次频谱采样。
 * bins 指向宿主复用的缓冲区，只能在当前帧回调中读取，不能跨帧缓存。
 */
export type SpectrumFrame = {
  session: number
  frameId: number
  timestamp: number
  sampleRate: number
  fftSize: number
  power: number
  bands: SpectrumBands
  energy: SpectrumLegacyEnergy
  /** 当前会话的媒体位置（秒）与可选起音权重（0 至 1），不改变原始频段和总能量。 */
  mediaTime?: number
  onset?: number
  bins?: Readonly<Uint8Array>
  source: SpectrumFrameSource
  playing: boolean
  paused: boolean
  degraded: boolean
}

export function emptySpectrumBands(): SpectrumBands {
  return { bass: 0, lowMid: 0, mid: 0, vocal: 0, treble: 0 }
}

export function emptySpectrumEnergy(): SpectrumLegacyEnergy {
  return { bass: 0, body: 0, air: 0 }
}

export function clampSpectrumValue(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}
