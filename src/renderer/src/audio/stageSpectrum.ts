import { readEnergy, readSpectrumBands, spectrumPower } from '../../../core/spectrumEnergy'
import { emptySpectrumBands, emptySpectrumEnergy, type SpectrumFrame } from '../../../shared/spectrumFrame'

export type StageSpectrumInput = {
  session: number
  timestamp: number
  mediaTime: number
  sampleRate: number
  bins: readonly number[]
  mode: 'live' | 'preview' | 'silent'
  spectrumFrameId?: number
}

// 预览只用确定性的合成频谱。切换曲目、打开工作室均不用借用播放中的音频。
function previewBins(seconds: number) {
  const bins = new Uint8Array(512)
  const pulse = Math.exp(-6 * ((seconds * 1.8) % 1))
  for (let i = 1; i < bins.length; i++) {
    const body = 72 + 28 * Math.sin(3 * seconds + i * 0.15)
    bins[i] = (body + 120 * pulse / (1 + i * 0.16)) / (1 + i / 200)
  }
  return bins
}

// 时钟打标和舞台取样必须同时通过媒体位置与采样时间检查，定位后不复用旧位置。
export function matchesSpectrum(frame: SpectrumFrame | undefined, session: number, mediaTime: number, now: number):
  frame is SpectrumFrame & { bins: Readonly<Uint8Array> } {
  return frame?.source === 'live' && frame.session === session && !!frame.bins?.length &&
    frame.mediaTime !== undefined && mediaTime >= 0 && Math.abs(frame.mediaTime - mediaTime) <= 0.08 &&
    now >= frame.timestamp && now - frame.timestamp <= 65
}

// 按端口复制可转移的缓冲区。转移宿主复用的 FFT 会使同帧其他消费者读到已分离数组。
export function stageSpectrum(input: StageSpectrumInput, shared: SpectrumFrame | undefined, nextId: () => number) {
  const { session, timestamp, mediaTime, mode } = input
  const timed = Number.isFinite(mediaTime) && mediaTime >= 0
  if (mode === 'live' && matchesSpectrum(shared, session, mediaTime, timestamp)) {
    const bins = shared.bins.slice()
    return { ...shared, bands: { ...shared.bands }, energy: { ...shared.energy }, bins }
  }

  const sampleRate = mode === 'preview' ? 48000 : input.sampleRate
  const usable = timed && mode === 'live' && input.bins.length >= 4 && input.bins.length <= 16384 &&
    Number.isFinite(sampleRate) && sampleRate >= 8000 && sampleRate <= 768000
  const bins = mode === 'preview' && timed ? previewBins(mediaTime) :
    usable ? Uint8Array.from(input.bins) : new Uint8Array(0)
  const bands = readSpectrumBands(emptySpectrumBands(), bins, sampleRate)
  const frame = {
    session, timestamp, frameId: nextId(), bins, bands, power: spectrumPower(bands),
    energy: readEnergy(emptySpectrumEnergy(), bins, sampleRate),
    sampleRate: bins.length ? sampleRate : 0, fftSize: bins.length * 2,
    playing: !!bins.length, paused: !bins.length, degraded: !bins.length && mode !== 'silent',
    source: bins.length ? mode : 'silent',
    mediaTime: timed ? mediaTime : undefined
  } satisfies SpectrumFrame
  return frame
}
