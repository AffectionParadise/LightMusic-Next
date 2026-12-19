// Offline verification only. Independent of the worklet detector.
// ITU-R BS.1770-5 Annex 2, example four-phase interpolation FIR in Q13.
const half = [
  14, -239, -155, -68, 90, 240, 271, 122, -161, -424, -477, -218, 272, 730, 832, 390, -487, -1364, -1641,
  -838, 1125, 3810, 6388, 7964
]
const h = half.concat(half.slice().reverse())
const itu = Array.from({ length: 4 }, (_, phase) =>
  Float64Array.from({ length: 12 }, (_, k) => h[4 * k + phase] / 8192)
)

// Denser offline phase grid with no parabolic interpolation. The 64-tap
// Blackman window also sets the bandwidth of the real-time sinc detector.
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

// Supply real samples on either side of the analysis window. Zero
// padding a cut through a steady sine creates spurious edge overshoots.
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
