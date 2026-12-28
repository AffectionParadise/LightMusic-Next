import { selectedMixDevice } from '../../core/autoMix'
import type { State, StageProbeResult } from '../../shared/model'
import { stageMemoryPeak, stageModels } from '../../shared/stageMeasurement'
import { runMixTask } from './mixTask'

// 用固定 120 BPM 立体声片段执行与播放过渡相同的分析，无需打开解码器或访问用户队列及缓存。
export function probePcm() {
  const rate = 44100,
    pcm = new Int16Array(rate * 2 * 12)
  for (let i = 0; i < pcm.length; i += 2) {
    const t = i / (2 * rate),
      beat = t % 0.5
    const kick = Math.sin(2 * Math.PI * 70 * t) * Math.exp(-beat * 16)
    pcm[i] = Math.round(14000 * kick + 5000 * Math.sin(2 * Math.PI * 220 * t))
    pcm[i + 1] = Math.round(14000 * kick + 4000 * Math.sin(2 * Math.PI * 330 * t))
  }
  return pcm
}

export class StageProbe {
  constructor(private metrics?: () => Electron.ProcessMetric[]) {}
  private active?: { token: string; controller: AbortController; result: StageProbeResult }
  stop(token?: string) {
    const job = this.active
    if (!job || (token && token !== job.token)) return
    this.active = undefined
    job.controller.abort()
    return job.result
  }
  async begin(token: string, state: State, dir: string) {
    if (this.active) return
    const p = state.prefs
    const { models } = stageModels(state)
    const device = p.mixGpu ? selectedMixDevice(state.mixDevices ?? [], p.mixAdapter)?.index : undefined
    const result: StageProbeResult = { passes: 0, models: [], failed: false }
    const controller = new AbortController()
    const job = (this.active = { token, controller, result })
    const signal = controller.signal
    if (this.metrics) {
      const metrics = this.metrics
      const sample = () => {
        try {
          result.memory = stageMemoryPeak(metrics(), result.memory)
        } catch { /* 缺少平台指标也要继续渲染测试。 */ }
      }
      sample()
      const timer = setInterval(sample, 1000)
      signal.addEventListener('abort', () => clearInterval(timer), { once: true })
    }
    const pcm = probePcm()
    const options = {
      dir,
      models,
      device,
      threads: p.mixThreads,
      side: 'a' as const,
      rate: 44100,
      channels: 2
    }
    const timeout = setTimeout(() => this.stop(token), 65000)
    return new Promise<boolean>((resolve) => {
      const record = (features: { models: string[]; beatProvider?: string }) => {
        if (signal.aborted) return
        if (features.models.length >= result.models.length) {
          result.models = features.models
          result.backend = features.beatProvider
        }
        resolve(true)
      }
      // 各轮不得重叠。首次 DSP 完成或收到工作线程进度时，开启隔离舞台的测量窗口。
      const loop = async () => {
        try {
          while (!signal.aborted) {
            const features = await runMixTask({ ...options, pcm: pcm.slice() }, signal, record)
            record(features)
            result.passes++
          }
        } catch {
          if (!signal.aborted) {
            result.failed = true
            controller.abort()
          }
        } finally {
          clearTimeout(timeout)
          if (this.active === job && !result.passes && result.failed) this.stop(token)
          resolve(false)
        }
      }
      void loop()
    })
  }
}
