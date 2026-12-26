import { mixBlock } from '../../../../core/stemMixer'
import { HtdemucsWgsl, HTDEMUCS_SEGMENT } from './runtime'
import { stemSamples, summarizeStems, type StemInput } from '../../../../core/foliaAnalysis'

let device: GPUDevice | undefined
let net: HtdemucsWgsl | undefined
async function load(bytes: Uint8Array, mix: boolean) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter || adapter.info?.isFallbackAdapter || HTDEMUCS_SEGMENT !== stemSamples) throw Error('No GPU')
  const end = bytes.length - 16
  const offset = Number(new DataView(bytes.buffer, bytes.byteOffset).getBigUint64(end + 8, true))
  if (!Number.isSafeInteger(offset) || offset <= 0 || offset >= end) throw Error('Invalid export')
  const manifest = JSON.parse(new TextDecoder().decode(bytes.subarray(offset, end)))
  if (manifest.bytes !== offset || manifest.segment !== stemSamples) throw Error('Invalid weights')
  device = await adapter.requestDevice()
  device.pushErrorScope('validation')
  net = await HtdemucsWgsl.create(device, bytes.subarray(0, offset), manifest, { sources: mix ? [0, 1, 3] : [0, 3] })
  if (await device.popErrorScope()) throw Error('Failed to initialize')
}
async function infer({ pcm, samples, weights, index, count }: StemInput & { index?: number; count?: number }) {
  if (weights) await load(weights, index != null)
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
self.onmessage = ({ data }: MessageEvent<StemInput>) => {
  if (!data) { net?.destroy(); device?.destroy(); return }
  void infer(data).then(value => self.postMessage(value), () => self.postMessage(null))
}
