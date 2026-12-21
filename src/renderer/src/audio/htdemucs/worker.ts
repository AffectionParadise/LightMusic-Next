import { HTDEMUCS_SEGMENT as size, HtdemucsWgsl } from './runtime'
import { compileStems, type NeuralRequest } from './filters'

async function separate(net: HtdemucsWgsl, input: Int16Array) {
  const n = input.length / 2
  const stems = Array.from({ length: 4 }, () => [new Float32Array(n), new Float32Array(n)])
  const norm = new Float32Array(n)
  const left = new Float32Array(size),
    right = new Float32Array(size)
  // Reflect the boundary instead of predicting against a sudden silence.
  // Three staggered windows per segment, with a ~3 ms offset coprime to
  // the STFT hop, avoid repeating the same frame alignment at each seam.
  const edge = size / 2
  const hop = Math.floor(size / 3) + 137
  for (let pos = -Math.floor(size / 3); pos < n; pos += hop) {
    const len = Math.min(n - pos, size)
    for (let i = 0; i < size; i++) {
      const t = Math.abs(pos + i) % (2 * n)
      const a = (t < n ? t : 2 * n - 1 - t) * 2
      left[i] = input[a] / 32768
      right[i] = input[a + 1] / 32768
    }
    const y = await net.run(left, right, { slice: 'paced' })
    for (let i = Math.max(0, -pos); i < len; i++) {
      const w = Math.min(1, (i + 1) / edge, (size - i) / edge)
      norm[pos + i] += w
      for (let k = 0; k < 4; k++) {
        stems[k][0][pos + i] += w * y.stems[k].left[i]
        stems[k][1][pos + i] += w * y.stems[k].right[i]
      }
    }
    if (pos + size >= n + size / 8) break
  }
  for (const lane of stems)
    for (const channel of lane)
      for (let i = 0; i < n; i++) {
        channel[i] /= norm[i]
        if (!Number.isFinite(channel[i])) throw Error('Invalid neural output')
      }
  return stems
}

export async function predict(req: NeuralRequest, progress?: (stage: string) => void) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter || adapter.info?.isFallbackAdapter) throw Error('WebGPU unavailable')
  const device = await adapter.requestDevice()
  let net: HtdemucsWgsl | undefined
  try {
    const bytes = req.weights
    const end = bytes.length - 16
    const offset = Number(new DataView(bytes.buffer, bytes.byteOffset).getBigUint64(end + 8, true))
    if (!Number.isSafeInteger(offset) || offset <= 0 || offset >= end) throw Error('Invalid export')
    const manifest = JSON.parse(new TextDecoder().decode(bytes.subarray(offset, end)))
    if (manifest.bytes !== offset || manifest.segment !== size) throw Error('Incompatible model')
    device.pushErrorScope('validation')
    net = await HtdemucsWgsl.create(device, bytes.subarray(0, offset), manifest, { sources: [0, 1, 2, 3] })
    const error = await device.popErrorScope()
    if (error) throw Error(error.message)
    progress?.('loaded')
    const a = await separate(net, req.pcm[0])
    progress?.('outgoing')
    const b = await separate(net, req.pcm[1])
    progress?.('incoming')
    return [a, b]
  } finally {
    net?.destroy()
    device.destroy()
  }
}

export async function render(req: NeuralRequest, progress?: (stage: string) => void) {
  return compileStems(req, await predict(req, progress))
}

if (typeof document === 'undefined' && typeof self !== 'undefined')
  self.onmessage = ({ data }: MessageEvent<NeuralRequest>) => {
    void render(data).then(
      (result) => self.postMessage(result),
      () => self.postMessage(null)
    )
  }
