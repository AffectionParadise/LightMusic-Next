import type { Frame } from './chorus'

// 8 kHz 单声道仅保留原信号、一阶差分与单极低通信号每 62.5 毫秒的均方根值，补足半秒频谱平均丢失的瞬态，
// 无需保存采样。
export function envelope(pcm: Int16Array, start: number) {
  const fine = new Float32Array(24)
  let low = pcm[start],
    prev = low
  for (let j = 0; j < 8; j++) {
    let power = 0,
      high = 0,
      bass = 0
    for (let i = start + 500 * j; i < start + 500 * (j + 1); i++) {
      const x = pcm[i]
      power += x * x
      high += (x - prev) ** 2
      low += 0.12 * (x - low)
      bass += low * low
      prev = x
    }
    fine[3 * j] = 10 * Math.log10(1 + power / 500)
    fine[3 * j + 1] = 10 * Math.log10(1 + high / 500)
    fine[3 * j + 2] = 10 * Math.log10(1 + bass / 500)
  }
  return fine
}

// 两条时间轴在起止处均指向乐句内部。逐频带检查底噪、持续反差和瞬时起音，五帧动态特征仅取当前段。
export function addDynamics(
  features: number[],
  frames: (Frame | undefined)[],
  centers: number[],
  release: boolean
) {
  const smooth = (x: number) => Math.max(-1, Math.min(1, x))
  for (const [index, center] of centers.entries()) {
    const level = (j: number, b: number) => {
      const shift = Math.floor(j / 8)
      const frame = frames[center + (release ? -shift : shift)]
      const slot = j & 7
      return frame?.fine?.[3 * (release ? 7 - slot : slot) + b] ?? 0
    }
    for (const band of [0, 1, 2]) {
      let pre = Infinity,
        post = Infinity,
        left = 0,
        right = 0,
        before = 0,
        after = 0
      for (let j = 0; j < 12; j++) {
        const p = level(-1 - j, band),
          q = level(j, band)
        pre = Math.min(pre, p)
        post = Math.min(post, q)
        left += p
        right += q
        if (j < 3) {
          before += p
          after += q
        }
      }
      features.push(smooth((post - pre) / 8), smooth((right - left) / 72), smooth((after - before) / 21))
      if (index) continue
      for (const j of [-16, -8, 0, 8, 16]) {
        let low = Infinity,
          top = -Infinity,
          total = 0
        for (let z = j; z < j + 8; z++) {
          const l = level(z, band)
          low = Math.min(low, l)
          top = Math.max(top, l)
          total += l
        }
        features.push(smooth((top - low - 5) / 8), smooth((total / 8 - (left + right) / 24) / 6))
      }
    }
  }
}
