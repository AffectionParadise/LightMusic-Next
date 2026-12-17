// 48 kHz K-weighting followed by 400 ms blocks at 100 ms intervals.
// The peak estimate is a four-phase windowed-sinc interpolation.
export function measureAudio(channels: Float32Array[], collect?: number[]) {
  const length = channels[0]?.length
  if (!length || length < 19200 || channels.some((x) => x.length !== length) || channels.length > 2)
    throw Error('Expected at least 400 ms of 48 kHz mono/stereo audio')
  const power = new Float64Array(Math.floor(length / 4800))
  const envelope = new Float32Array(240)
  let peak = 0
  const kernels = [0.25, 0.5, 0.75].map((f) => {
    const taps = Array.from({ length: 16 }, (_, i) => {
      const x = i - 7 - f
      return (Math.sin(Math.PI * x) / (Math.PI * x)) * (0.5 + 0.5 * Math.cos((Math.PI * x) / 8))
    })
    const sum = taps.reduce((a, b) => a + b)
    return taps.map((x) => x / sum)
  })
  for (const data of channels) {
    let x1 = 0,
      x2 = 0,
      v1 = 0,
      v2 = 0,
      y1 = 0,
      y2 = 0
    for (let i = 0; i < length; i++) {
      const x = data[i]
      const v =
        1.53512485958697 * x -
        2.69169618940638 * x1 +
        1.19839281085285 * x2 +
        1.69065929318241 * v1 -
        0.73248077421585 * v2
      const y = v - 2 * v1 + v2 + 1.99004745483398 * y1 - 0.99007225036621 * y2
      x2 = x1
      x1 = x
      v2 = v1
      v1 = v
      y2 = y1
      y1 = y
      const b = Math.floor(i / 4800)
      if (b < power.length) power[b] += y * y
      const slot = Math.floor((i * envelope.length) / length)
      envelope[slot] = Math.max(envelope[slot], Math.abs(x))
      peak = Math.max(peak, Math.abs(x))
      if (i < 7 || i + 8 >= length) continue
      for (let k = 0; k < 3; k++) {
        let z = 0
        for (let j = 0; j < 16; j++) z += data[i + j - 7] * kernels[k][j]
        peak = Math.max(peak, Math.abs(z))
      }
    }
  }
  const loud = (p: number) => -0.691 + 10 * Math.log10(p)
  const blocks: number[] = []
  for (let i = 3; i < power.length; i++) {
    const p = (power[i] + power[i - 1] + power[i - 2] + power[i - 3]) / 19200
    if (loud(p) >= -70) blocks.push(p)
  }
  if (!blocks.length || !peak) throw Error('No measurable signal')
  if (collect) for (const x of blocks) collect.push(x)
  return {
    lufs: integratedLoudness(blocks),
    peak: +(20 * Math.log10(peak)).toFixed(2),
    wave: Array.from(envelope, (x) => Math.round(Math.min(1, x / peak) * 100))
  }
}
// Apply the relative gate only after pooling all absolute-gated blocks.
export function integratedLoudness(blocks: number[]) {
  if (!blocks.length) throw Error('No measurable signal')
  const mean = (items: number[]) => items.reduce((a, b) => a + b, 0) / items.length
  const threshold = mean(blocks) / 10
  const power = mean(blocks.filter((x) => x >= threshold))
  if (!Number.isFinite(power) || power <= 0) throw Error('Invalid energy')
  return +(-0.691 + 10 * Math.log10(power)).toFixed(2)
}
export function targetGain(measurement: { lufs: number; peak: number }, target: number) {
  return Math.max(-36, Math.min(12, target - measurement.lufs, -1 - measurement.peak))
}
