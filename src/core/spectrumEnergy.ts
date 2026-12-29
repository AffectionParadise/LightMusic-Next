// 频段按实际采样率分界。计算与频谱条数、渲染样式、颜色及显示上限无关。
export type SpectrumEnergy = { bass: number; body: number; air: number }
export const silence = (): SpectrumEnergy => ({ bass: 0, body: 0, air: 0 })

function band(bins: ArrayLike<number>, start: number, end: number) {
  if (end <= start) return 0
  let power = 0
  let peak = 0
  for (let i = start; i < end; i++) {
    const value = bins[i]
    if (!(value > 0 && value <= 255)) continue
    power += value * value
    peak = Math.max(peak, value)
  }
  // 在分析器的对数刻度上混合均方根和少量峰值，保留单音，抑制宽频段内的孤立噪点。
  const energy = (0.72 * Math.sqrt(power / (end - start)) + 0.28 * peak) / 255
  const gated = Math.max(0, (energy - 0.085) / 0.915)
  return (1.5 * gated) / (1 + 0.5 * gated)
}

export function readEnergy(out: SpectrumEnergy, bins: ArrayLike<number>, rate: number) {
  const n = bins.length
  if (n < 4 || n > 16384 || !Number.isFinite(rate) || rate < 8000 || rate > 768000) {
    out.bass = out.body = out.air = 0
    return out
  }
  const scale = (2 * n) / rate
  const first = Math.max(1, Math.ceil(32 * scale))
  const middle = Math.max(first + 1, Math.ceil(180 * scale))
  const upper = Math.max(middle, Math.ceil(2200 * scale))
  out.bass = band(bins, first, middle)
  out.body = band(bins, middle, upper)
  out.air = band(bins, upper, Math.min(n, Math.ceil(10500 * scale)))
  return out
}
