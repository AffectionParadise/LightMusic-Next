import { utilityProcess } from 'electron'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { windowSamples, type StemInput } from '../../core/foliaAnalysis'
import { blockPosition, overlap, type MixBlock } from '../../core/stemMixer'
import { hasNative } from './foliaNative'

export type NativeMix = (part: StemInput, index: number, count: number) => Promise<MixBlock | undefined>

// One model per live session. Only the parent can select a directory or supply PCM.
// Never queue stale inferences behind a seek or a second concurrent renderer request.
export async function openNativeMixer(dir: string, signal: AbortSignal): Promise<NativeMix | undefined> {
  if (!hasNative() || signal.aborted) return
  const temp = await mkdtemp(join(tmpdir(), 'lm-folia-mixer-'))
  const remove = () => rm(temp, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
  let child
  try {
    signal.throwIfAborted()
    child = utilityProcess.fork(fileURLToPath(new URL('./foliaNative.js', import.meta.url)), [], {
      serviceName: 'LightMusic MNN mixer', stdio: 'ignore'
    })
  } catch { await remove(); return }
  const worker = child
  let closed = false
  let pending: ((value?: unknown) => void) | undefined
  const stop = () => {
    if (closed) return
    closed = true
    pending?.()
    worker.kill()
  }
  signal.addEventListener('abort', stop, { once: true })
  worker.once('exit', () => {
    signal.removeEventListener('abort', stop)
    closed = true
    pending?.()
    void remove()
  })
  worker.on('message', data => pending?.(data))
  const call = (input: unknown) => new Promise<unknown>(resolve => {
    if (closed || pending) return resolve(undefined)
    const timer = setTimeout(stop, 20000)
    pending = value => {
      clearTimeout(timer)
      pending = undefined
      resolve(value)
    }
    try { worker.postMessage(input) } catch { stop() }
  })
  if (await call({ task: 'live', dir, temp }) !== 'ready') { stop(); return }
  return async (part, index, count) => {
    if (closed || pending) return
    const block = await call({ part, index, count }) as MixBlock | undefined
    const size = Math.min(windowSamples, count - index * windowSamples) + (index ? overlap : 0)
    if (closed || !block || block.offset !== blockPosition(index) ||
        !Array.isArray(block.channels) || block.channels.length !== 4 ||
        !block.channels.every(pair => Array.isArray(pair) && pair.length === 2 &&
          pair.every(channel => channel instanceof Float32Array && channel.length === size))) {
      stop()
      return
    }
    return block
  }
}
