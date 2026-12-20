import { parentPort, workerData } from 'node:worker_threads'
import { enhanceMix } from './mixModels'
import { analyzeMix, type MixFeatures } from '../core/mixAnalysis'

type Input = {
  pcm: Int16Array
  rate: number
  channels: number
  models: boolean[]
  dir: string
  side?: 'a' | 'b'
  threads: number
  device?: number
  runtime?: string
}
async function analyze(input: Input) {
  const { pcm, rate, channels } = input
  const samples = new Float32Array(Math.floor((pcm.length * 22050) / (rate * channels)))
  const step = (rate * channels) / 22050
  for (let i = 0; i < samples.length; i++) {
    for (let j = 0; j < step; j++) samples[i] += pcm[i * step + j] / (32768 * step)
  }
  const features = analyzeMix(samples, 22050)
  if (input.models.some(Boolean)) {
    const progress = () =>
      parentPort ? parentPort.postMessage({ progress: features }) : process.send?.({ progress: features })
    progress()
    await enhanceMix(
      features,
      samples,
      pcm,
      channels,
      input.dir,
      input.models,
      progress,
      input.side,
      input.threads,
      input.runtime,
      input.device
    )
  }
  return features
}
if (parentPort) void analyze(workerData).then((result) => parentPort!.postMessage(result))
else if (process.send) {
  process.on('disconnect', () => process.exit(0))
  process.once('message', (input: Input) => {
    void analyze(input)
      .then((result: MixFeatures) => process.send?.({ result }, () => process.exit(0)))
      .catch(() => process.exit(1))
  })
}
