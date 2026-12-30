import { clampSpectrumValue, type SpectrumFrame } from '../shared/spectrumFrame'

// 模组可以重写自己数组上的 set，恢复副本时不能将宿主频谱作为参数传给它。
const copyBins = Uint8Array.prototype.set

// 每个激活入口和挂载实例独享一个视图。模组拿不到帧、媒体时钟、分析器或宿主缓冲区。
export function foliumAudio(read: () => SpectrumFrame | undefined) {
  let buffer: Uint8Array | undefined
  const bands = Object.freeze({
    get bass() { return clampSpectrumValue(read()?.bands.bass ?? 0) },
    get lowMid() { return clampSpectrumValue(read()?.bands.lowMid ?? 0) },
    get mid() { return clampSpectrumValue(read()?.bands.mid ?? 0) },
    get vocal() { return clampSpectrumValue(read()?.bands.vocal ?? 0) },
    get treble() { return clampSpectrumValue(read()?.bands.treble ?? 0) }
  })
  return Object.freeze({
    getPower: () => clampSpectrumValue(read()?.power ?? 0),
    getBands: () => bands,
    getSpectrum() {
      const bins = read()?.bins
      if (!bins?.length) return null
      // Uint8Array 无法冻结元素。每次读取恢复本模组的副本，也兼容模组转移掉上次的数组。
      if (buffer?.length !== bins.length) buffer = new Uint8Array(bins.length)
      copyBins.call(buffer, bins)
      return buffer
    }
  })
}

// 只按同一模组在一帧内的同步开销计费。降档后仍留探测帧，连续稳定一段时间才恢复。
export function foliumBudget() {
  let timestamp = -Infinity
  let lastDraw = -Infinity
  let elapsed = 0
  let pressure = 0
  let stableSince = -1
  let reduced = false
  let draw = true
  return {
    admit(now: number) {
      if (now === timestamp) return draw
      if (now < timestamp || !Number.isFinite(now)) return false
      if (draw) {
        if (elapsed > 8) {
          // 长时间超支也不累积欠账，否则恢复后一次尖峰就会再次降档。
          pressure = Math.min(3, pressure + 1)
          stableSince = -1
          if (pressure >= 3) reduced = true
        } else {
          pressure = Math.max(0, pressure - 1)
          if (reduced && elapsed < 5) {
            if (stableSince < 0) stableSince = timestamp
            if (timestamp - stableSince >= 1500) reduced = false
          } else stableSince = -1
        }
      }
      if (now - timestamp > 350) stableSince = -1
      timestamp = now
      elapsed = 0
      draw = !reduced || now - lastDraw >= 1000 / 15 - 0.5
      if (draw) lastDraw = now
      return draw
    },
    charge(ms: number) { elapsed += Math.max(0, ms) },
    get reduced() { return reduced }
  }
}
