import { utilityProcess } from 'electron'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { StemFeed } from '../../services/foliaWindows'
import { NativeStemCollector, type FoliaFeatures } from '../../core/foliaAnalysis'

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
      // The scan owns the whole-track deadline. Require real progress on each 3 s window.
      const collector = task === 'stems' ? new NativeStemCollector(pcm.length / 2) : undefined
      const feed = task === 'stems' ? new StemFeed(pcm) : undefined
      let completed = 0
      const beatBlocks = Math.ceil((Math.floor(pcm.length / (4 * 441)) + 1) / 1488)
      let stopped = false
      const stop = () => { stopped = true; clearTimeout(idle); cancel() }
      const idle = setTimeout(stop, 30000)
      signal.addEventListener('abort', stop, { once: true })
      child.once('exit', () => {
        clearTimeout(idle)
        signal.removeEventListener('abort', stop)
        resolve(signal.aborted ? undefined : result)
      })
      child.on('message', data => {
        if (stopped || signal.aborted) return
        if (collector) {
          if (data && typeof data === 'object' && 'need' in data) {
            // Requests do not count as progress and cannot extend the deadline.
            const part = feed?.take(data.need, completed)
            if (!part) { stop(); return }
            try { child.postMessage({ start: data.need, part }) } catch { stop() }
            return
          }
          if (!collector.append(data)) { stop(); return }
          completed++
          result = collector.complete()
          if (!result) { idle.refresh(); return }
        } else if (typeof data === 'number') {
          if (data !== ++completed || data > beatBlocks) { stop(); return }
          idle.refresh()
          return
        } else result = completed === beatBlocks ? data || undefined : undefined
        stop()
      })
      try {
        child.postMessage(task === 'beat' ? { dir, pcm, task, temp } : { dir, frames: pcm.length / 2, task, temp })
      } catch { stop() }
    })
  } catch { return } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 2 }).catch(() => {})
  }
}
