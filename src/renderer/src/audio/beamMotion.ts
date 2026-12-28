// 分离短促起音和局部电平，避免持续低音使边缘一直高亮或整圈加速。
export function beamMotion(binHz: number) {
  const bass = Math.max(1, Math.round(200 / binHz))
  const end = Math.round(2600 / binHz)
  let low = 0, mid = 0, pulse = 0, travel = 0
  return (bins: Uint8Array, delta: number, progress: number) => {
    let kick = 0, body = 0
    for (let i = 1; i <= bass; i++) kick = Math.max(kick, bins[i])
    for (let i = bass + 1; i <= end; i++) body += bins[i] ** 2
    body = Math.sqrt(body / (end - bass))
    const dt = Math.min(0.08, Math.max(0, delta))
    const ease = (seconds: number) => 1 - Math.exp(-dt / seconds)
    const rise = Math.max(0, kick - low - 10) / 90 + Math.max(0, body - mid - 5) / 55
    low += (kick - low) * ease(0.19)
    mid += (body - mid) * ease(0.15)
    const beat = Math.min(1, rise)
    pulse += (beat - pulse) * ease(beat > pulse ? 0.046 : 0.21)
    const overlap = Math.sin(Math.PI * Math.max(0, Math.min(1, progress)))
    // 对速度积分，避免速度回落时用时间乘当前速度导致灯光倒退。
    const speed = 0.75 + 0.39 * overlap + 0.52 * pulse
    travel += dt * speed
    return {
      travel,
      brightness: 0.64 + 0.15 * overlap + 0.21 * pulse,
      length: 185 + 96 * overlap + 115 * pulse
    }
  }
}
