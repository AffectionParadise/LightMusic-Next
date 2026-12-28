import { envelope } from './chorusEnvelope'
import { ChorusAudio, type Frame } from './chorus'

// 8 kHz 单声道有符号 16 位 PCM，每半秒取四个汉宁窗。对数间隔滤波器提取不受母带增益影响的相对频谱轮廓，
// 均方根动态单独测量。
const size = 512
const window = Float32Array.from(
  { length: size },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1))
)
const filters = Float64Array.from(
  { length: 36 },
  (_, k) => 2 * Math.cos((2 * Math.PI * 65 * 2 ** (k / 6)) / 8000)
)
export function scanPcm(pcm: Int16Array) {
  const frames: (Frame | undefined)[] = []
  const samples = new Float32Array(size)
  for (let start = 0; start + 4000 <= pcm.length; start += 4000) {
    let power = 0
    for (let i = start; i < start + 4000; i++) power += pcm[i] * pcm[i]
    if (power / 4000 < 16) {
      frames.push(undefined)
      continue
    }
    const shape = new Float32Array(filters.length)
    for (let p = start + 244; p < start + 4000; p += 1000) {
      for (let i = 0; i < size; i++) samples[i] = pcm[p + i] * window[i]
      for (let k = 0; k < filters.length; k++) {
        const c = filters[k]
        let a = 0,
          b = 0
        for (let i = 0; i < size; i++) {
          const x = samples[i] + c * a - b
          b = a
          a = x
        }
        shape[k] += Math.sqrt(Math.sqrt(Math.max(0, a * a + b * b - c * a * b)))
      }
    }
    const mean = shape.reduce((sum, x) => sum + x, 0) / shape.length
    for (let k = 0; k < shape.length; k++) shape[k] /= mean || 1
    frames.push({ shape, fine: envelope(pcm, start), energy: 10 * Math.log10(power / 4000) })
  }
  return ChorusAudio.scan(frames)
}
