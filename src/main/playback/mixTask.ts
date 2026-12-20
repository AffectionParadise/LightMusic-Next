import { fork } from 'node:child_process'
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
  side: 'a' | 'b'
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
    const child = fork(fileURLToPath(url), [], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      execArgv: [],
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      serialization: 'advanced',
      signal
    })
    child.on('error', reject)
    child.once('exit', () => reject(Error('Analysis stopped')))
    child.on('message', (data: { progress?: MixFeatures; result?: MixFeatures }) => {
      if (signal.aborted) return
      if (data.progress) progress(data.progress)
      if (data.result) resolve(data.result)
    })
    child.send({ ...input, runtime }, (err) => {
      if (err) {
        child.kill()
        reject(err)
      }
    })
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
