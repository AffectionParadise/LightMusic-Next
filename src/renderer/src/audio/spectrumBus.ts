import { readEnergy, silence } from '../../../core/spectrumEnergy'

type MediaTime = () => number | undefined
let spectrumBus: { source: AnalyserNode; ready: (token: number) => boolean; mediaTime?: MediaTime } | undefined
export function previewContext() {
  const ctx = spectrumBus?.source.context
  return ctx && ctx instanceof AudioContext ? ctx : undefined
}
export function connectSpectrum(token: number) {
  if (!spectrumBus) return
  const bus = spectrumBus
  const { source, ready } = bus
  let closed = false
  const rate = source.context.sampleRate
  const node = source.context.createAnalyser()
  node.fftSize = rate > 96000 ? 8192 : rate > 48000 ? 4096 : 2048
  node.smoothingTimeConstant = 0
  node.maxDecibels = -16
  node.minDecibels = -80
  const bins = new Uint8Array(node.frequencyBinCount)
  source.connect(node)
  return {
    rate,
    fftSize: node.fftSize,
    mediaTime: bus.mediaTime,
    current: () => !closed && spectrumBus === bus,
    read() {
      if (closed || spectrumBus !== bus || !ready(token)) return
      if (source.context.state && source.context.state !== 'running') return
      node.getByteFrequencyData(bins)
      return bins
    },
    close() {
      if (closed) return
      closed = true
      source.disconnect(node)
    }
  }
}

// 同一音频图、会话和动画帧共享一次 FFT。调用者只读复用的数组，不缓存到下一帧。
function openFrameSource(token: number) {
  const input = connectSpectrum(token)
  if (!input) return
  let sampled = -1
  let measured = -1
  let bins: Uint8Array | undefined
  const energy = silence()
  const read = (now: number) => {
    if (!input.current()) return
    if (sampled !== now) {
      sampled = now
      bins = input.read()
    }
    return bins
  }
  return {
    token,
    input,
    read,
    users: 0,
    energy(now: number) {
      const frame = read(now)
      if (!frame) return
      if (measured !== now) {
        readEnergy(energy, frame, input.rate)
        measured = now
      }
      return energy
    }
  }
}

let shared: ReturnType<typeof openFrameSource>
let failedBus: typeof spectrumBus
let retryAfter = 0
export function shareSpectrum(token: number) {
  if (!spectrumBus) return
  if (!shared || shared.token !== token || !shared.input.current()) {
    // 音频设备正在切换时分析节点可能无法创建。新图不受旧图重试间隔影响。
    if (spectrumBus === failedBus && performance.now() < retryAfter) return
    try {
      shared = openFrameSource(token)
      failedBus = undefined
    } catch {
      failedBus = spectrumBus
      retryAfter = performance.now() + 500
      return
    }
  }
  if (!shared) return
  const owner = shared
  owner.users++
  let closed = false
  return {
    rate: owner.input.rate,
    fftSize: owner.input.fftSize,
    ...(owner.input.mediaTime && { mediaTime: owner.input.mediaTime }),
    current: () => !closed && owner.input.current(),
    read: (now: number) => (closed ? undefined : owner.read(now)),
    energy: (now: number) => (closed ? undefined : owner.energy(now)),
    close() {
      if (closed) return
      closed = true
      if (--owner.users === 0) {
        if (owner === shared) shared = undefined
        owner.input.close()
      }
    }
  }
}

// 旧挂载的清理不能移除新音频图。旧频谱连接在换图或关闭后也不能返回过期帧。
export function attachSpectrum(source: AnalyserNode, ready: (token: number) => boolean, mediaTime?: MediaTime) {
  const bus = { source, ready, mediaTime }
  spectrumBus = bus
  return () => {
    if (spectrumBus === bus) spectrumBus = undefined
    if (failedBus === bus) failedBus = undefined
  }
}
