import { utilityProcess } from 'electron'
import { fileURLToPath } from 'node:url'
import type { MixFeatures } from '../../core/mixAnalysis'
import { task } from '../worker'
import { mixRuntime } from './mixDevices'

type Input = {
  pcm: Int16Array
  rate: number
  channels: number
  models: boolean[]
  dir: string
  threads: number
  side?: 'a' | 'b' | 'whole'
  device?: number
}
const url = new URL('./mixWorker.js', import.meta.url)
// Native ORT owns process-global backend state. An isolated process lets a
// driver failure or cancellation release its resources without killing audio.
function nativeAnalysis(
  input: Input,
  runtime: string,
  signal: AbortSignal,
  progress: (f: MixFeatures) => void
) {
  return new Promise<MixFeatures>((resolve, reject) => {
    signal.throwIfAborted()
    const child = utilityProcess.fork(fileURLToPath(url), [], {
      serviceName: 'LightMusic audio analysis',
      stdio: 'ignore'
    })
    const stop = () => {
      child.kill()
    }
    signal.addEventListener('abort', stop, { once: true })
    child.once('exit', () => {
      signal.removeEventListener('abort', stop)
      reject(Error('Analysis stopped'))
    })
    child.on('message', (data: { progress?: MixFeatures; result?: MixFeatures }) => {
      if (signal.aborted) return
      if (data.progress) progress(data.progress)
      if (data.result) {
        resolve(data.result)
        stop()
      }
    })
    try {
      child.postMessage({ ...input, runtime })
    } catch (error) {
      stop()
      reject(error)
    }
  })
}
export async function runMixTask(input: Input, signal: AbortSignal, progress: (f: MixFeatures) => void) {
  const runtime = input.models.some(Boolean) && mixRuntime()
  if (runtime) {
    try {
      return await nativeAnalysis(input, runtime, signal, progress)
    } catch {
      signal.throwIfAborted()
    }
  }
  return task<MixFeatures>(url, input, signal, [input.pcm.buffer as ArrayBuffer], progress)
}
