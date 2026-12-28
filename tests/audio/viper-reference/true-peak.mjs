// 仅供离线验证，独立于工作线程检测器。采用 ITU-R BS.1770-5 附录 2 的 Q13 四相插值 FIR 示例。
const half = [
  14, -239, -155, -68, 90, 240, 271, 122, -161, -424, -477, -218, 272, 730, 832, 390, -487, -1364, -1641,
  -838, 1125, 3810, 6388, 7964
]
const h = half.concat(half.slice().reverse())
const itu = Array.from({ length: 4 }, (_, phase) =>
  Float64Array.from({ length: 12 }, (_, k) => h[4 * k + phase] / 8192)
)

// 离线加密相位网格，不作抛物线插值。64 抽头 Blackman 窗也决定实时 sinc 检测器的带宽。
const check = Array.from({ length: 15 }, (_, p) => {
  const curve = Float64Array.from({ length: 64 }, (_, k) => {
    const x = (k - 31 - (p + 1) / 16) * Math.PI
    return (Math.sin(x) / x) * (0.42 + 0.5 * Math.cos(x / 32) + 0.08 * Math.cos(x / 16))
  })
  const sum = curve.reduce((s, v) => s + v)
  return curve.map((v) => v / sum)
})

function interpolated(x, curves, trim, peak) {
  const n = curves[0].length
  for (let i = trim - n / 2; i < x.length - trim - n / 2; i++) {
    for (const kernel of curves) {
      let y = 0
      for (let j = 0; j < n; j++) y += x[i + j] * kernel[j]
      peak = Math.max(peak, Math.abs(y))
    }
  }
  return peak
}

// 分析窗两侧提供真实样本，截断稳态正弦后补零会产生虚假边缘过冲。
export function measurePeaks(channels, trim = 32) {
  let sample = 0,
    itu4 = 0,
    sinc16 = 0
  for (const x of channels) {
    if (trim < 32 || x.length <= 2 * trim) throw Error('Incomplete peak measurement')
    for (let i = trim; i < x.length - trim; i++) sample = Math.max(sample, Math.abs(x[i]))
    itu4 = interpolated(x, itu, trim, itu4)
    sinc16 = interpolated(x, check, trim, Math.max(sinc16, sample))
  }
  return { sample, itu4, sinc16 }
}
