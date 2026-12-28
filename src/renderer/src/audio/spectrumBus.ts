let spectrumBus: { source: AnalyserNode; ready: (token: number) => boolean } | undefined
export function previewContext() {
  const ctx = spectrumBus?.source.context
  return ctx instanceof AudioContext ? ctx : undefined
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
    read() {
      if (closed || spectrumBus !== bus || !ready(token)) return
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

// 旧挂载的清理不能移除新音频图。旧频谱连接在换图或关闭后也不能返回过期帧。
export function attachSpectrum(source: AnalyserNode, ready: (token: number) => boolean) {
  const bus = { source, ready }
  spectrumBus = bus
  return () => {
    if (spectrumBus === bus) spectrumBus = undefined
  }
}
