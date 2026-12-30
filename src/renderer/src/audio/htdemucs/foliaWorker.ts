import { parseHtdemucsWeights } from './runtimeContract'
import { mixBlock } from '../../../../core/stemMixer'
import { HtdemucsWgsl, HTDEMUCS_SEGMENT } from './runtime'
import { stemSamples, summarizeStems, type StemInput } from '../../../../core/foliaAnalysis'

let device: GPUDevice | undefined
let net: HtdemucsWgsl | undefined
let generation = 0
async function load(bytes: Uint8Array, mix: boolean, request: number) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter || adapter.info?.isFallbackAdapter || HTDEMUCS_SEGMENT !== stemSamples) throw Error('No GPU')
  if (request !== generation) return
  const parsed = parseHtdemucsWeights(bytes)
  const next = await adapter.requestDevice()
  try {
    if (request !== generation) return next.destroy()
    const model = await HtdemucsWgsl.create(next, parsed.weights, parsed.manifest, { sources: mix ? [0, 1, 3] : [0, 3] })
    if (request !== generation) {
      model.destroy()
      return next.destroy()
    }
    device = next
    net = model
  } catch (error) {
    next.destroy()
    throw error
  }
}
async function infer({ pcm, samples, weights, index, count }: StemInput & { index?: number; count?: number }, request: number) {
  if (weights) await load(weights, index != null, request)
  if (request !== generation) return
  if (!net || !device) throw Error('No model')
  const left = new Float32Array(stemSamples), right = new Float32Array(stemSamples)
  for (let i = 0; i < stemSamples; i++) {
    left[i] = pcm[2 * i] / 32768
    right[i] = pcm[2 * i + 1] / 32768
  }
  const result = await Promise.race([
    net.run(left, right, { slice: 'paced' }),
    device.lost.then(() => { throw Error('Device lost') })
  ])
  if (index != null && count) return mixBlock(index, pcm, samples, count, result.stems)
  const mono = result.stems.map(({ left, right }) => left.map((x, i) => (x + right[i]) / 2))
  if (mono.some(channel => !channel.every(Number.isFinite))) throw Error('Invalid output')
  return summarizeStems(mono[0], mono[1], samples)
}
self.onmessage = ({ data }: MessageEvent<StemInput | null>) => {
  // 同一模型的连续分窗共用设备。替换模型或关闭后，旧设备的迟到结果不能交给新任务。
  if (!data || data.weights) {
    generation++
    net?.destroy()
    device?.destroy()
    net = undefined
    device = undefined
  }
  if (!data) return
  const request = generation
  const reply = (value: unknown) => { if (request === generation) self.postMessage(value) }
  void infer(data, request).then(reply, () => reply(null))
}
