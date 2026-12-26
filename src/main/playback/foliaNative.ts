import { utilityProcess } from 'electron'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FoliaFeatures } from '../../core/foliaAnalysis'

export function hasNative() {
  return existsSync(fileURLToPath(new URL('./mnn/identity.json', import.meta.url)))
}

// The child may be terminated in the middle of a native call. Its parent owns cleanup.
export async function nativeFeatures(task: 'beat' | 'stems', dir: string, pcm: Int16Array, signal: AbortSignal) {
  if (!hasNative() || signal.aborted || (task === 'beat' && !existsSync(join(dir, 'beat_this-wgsl.bin')))) return
  const temp = await mkdtemp(join(tmpdir(), 'lm-folia-native-')).catch(() => undefined)
  if (!temp) return
  try {
    if (signal.aborted) return
    const child = utilityProcess.fork(fileURLToPath(new URL('./foliaNative.js', import.meta.url)), [], {
      serviceName: 'LightMusic MNN', stdio: 'ignore'
    })
    return await new Promise<FoliaFeatures | undefined>(resolve => {
      let result: FoliaFeatures | undefined
      const cancel = () => { child.kill() }
      const limit = AbortSignal.any([signal, AbortSignal.timeout(task === 'beat' ? 30000 : 120000)])
      limit.addEventListener('abort', cancel, { once: true })
      child.once('exit', () => {
        limit.removeEventListener('abort', cancel)
        resolve(limit.aborted ? undefined : result)
      })
      child.once('message', data => { result = data || undefined; cancel() })
      try { child.postMessage({ dir, pcm, task, temp }) } catch { cancel() }
    })
  } catch { return } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 2 }).catch(() => {})
  }
}
