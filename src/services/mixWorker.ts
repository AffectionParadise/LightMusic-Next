import { parentPort, workerData } from 'node:worker_threads'
import { enhanceMix } from './mixModels'
import { analyzeMix } from '../core/mixAnalysis'
const { pcm, rate, channels } = workerData as { pcm: Int16Array; rate: number; channels: number }
const samples = new Float32Array(Math.floor((pcm.length * 22050) / (rate * channels)))
const step = (rate * channels) / 22050
for (let i = 0; i < samples.length; i++) {
  for (let j = 0; j < step; j++) samples[i] += pcm[i * step + j] / (32768 * step)
}
const features = analyzeMix(samples, 22050)
if (workerData.models.some(Boolean)) {
  const progress = () => parentPort!.postMessage({ progress: features })
  progress()
  void enhanceMix(
    features,
    samples,
    pcm,
    channels,
    workerData.dir,
    workerData.models,
    progress,
    workerData.side,
    workerData.threads
  ).finally(() => parentPort!.postMessage(features))
} else parentPort!.postMessage(features)
