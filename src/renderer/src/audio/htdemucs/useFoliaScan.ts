import { useEffect } from 'react'
import type { StemSummary } from '../../../../core/foliaAnalysis'

export function useFoliaScan(job?: string) {
  useEffect(() => {
    if (!job) return
    const worker = new Worker(new URL('./foliaWorker.ts', import.meta.url), { type: 'module' })
    let alive = true
    let index = 0
    // Pace the next slice when UI frames fall behind. Never wait on a hidden document.
    let last = 0, slow = 0, frame = 0
    const sample = (now: number) => {
      slow = !document.hidden && last && now - last > 55 ? slow + 1 : Math.max(0, slow - 1)
      last = now
      frame = requestAnimationFrame(sample)
    }
    frame = requestAnimationFrame(sample)
    const next = async (summary?: StemSummary | null) => {
      if (!alive) return
      if (summary && slow >= 6 && !document.hidden) {
        const deadline = performance.now() + 3000
        while (alive && slow >= 3 && !document.hidden && performance.now() < deadline)
          await new Promise(resolve => setTimeout(resolve, 120))
        if (!alive) return
        if (!document.hidden && slow >= 3) summary = null
      }
      const input = await window.light.foliaWindow(job, index++, summary).catch(() => undefined)
      if (!alive) return
      if (!input) {
        cancelAnimationFrame(frame)
        worker.postMessage(null)
        worker.terminate()
        alive = false
        return
      }
      worker.postMessage(input, [input.pcm.buffer, ...(input.weights ? [input.weights.buffer] : [])])
    }
    worker.onmessage = event => { void next(event.data) }
    worker.onerror = () => { void next(null) }
    const timer = setTimeout(async () => {
      // Verify an actual GPU before moving the 92 MB weights across IPC.
      const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null)
      void next(adapter && !adapter.info.isFallbackAdapter ? undefined : null)
    }, 0)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      alive = false
      worker.terminate()
    }
  }, [job])
}
