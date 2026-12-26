import type { RGB } from '../../../core/artwork'
import type { Artwork, Settings } from './artwork'

export type Still = {
  width: number
  height: number
  maskWidth: number
  maskHeight: number
  colors: Artwork['colors']
  pair?: Artwork['pair']
  settings: Settings
  base: RGB
  fg: RGB
  dialog: boolean
}

// Only procedural stills are independent of the source bitmap. A consumer
// owns at most one job. Never send a URL, image or canvas to the worker.
export function prepareStill(job: Still, signal: AbortSignal): Promise<ImageData | undefined> | undefined {
  if (!['fluid', 'fbm', 'cloud'].includes(job.settings.texture) || signal.aborted ||
      typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return
  return new Promise<ImageData | undefined>(resolve => {
    let worker: Worker | undefined
    const cancel = () => finish()
    const timer = setTimeout(cancel, 3000)
    function finish(result?: ImageData) {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      worker?.terminate()
      resolve(result)
    }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      worker = new Worker(new URL('./stillArtwork.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => finish(data ?? undefined)
      worker.onerror = event => {
        event.preventDefault()
        cancel()
      }
      worker.onmessageerror = cancel
      worker.postMessage(job)
    } catch {
      cancel()
    }
  })
}
