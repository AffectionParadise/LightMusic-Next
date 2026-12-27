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

// Only these procedural textures are independent of the source bitmap. Pass
// the palette once, then just the animation time. Never queue stale frames.
export function artworkFrames(job: Still) {
  if (!['fluid', 'fbm', 'cloud'].includes(job.settings.texture) ||
      typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return
  let worker: Worker
  try {
    worker = new Worker(new URL('./stillArtwork.worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return
  }
  type Receive = (image?: ImageData) => void
  let receive: Receive | undefined
  let timer: number | undefined
  let first = true
  let closed = false
  function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    receive = undefined
    worker.terminate()
  }
  function fail() {
    const fallback = receive
    close()
    fallback?.()
  }
  worker.onerror = event => {
    event.preventDefault()
    fail()
  }
  worker.onmessageerror = fail
  worker.onmessage = ({ data }) => {
    if (!(data instanceof ImageData) || data.width !== job.width || data.height !== job.height) return fail()
    clearTimeout(timer)
    const next = receive
    receive = undefined
    next?.(data)
  }
  return {
    close,
    get busy() { return !!receive },
    paint(time: number, accept: Receive) {
      if (closed) return accept()
      if (receive) return
      receive = accept
      timer = window.setTimeout(fail, 3000)
      try {
        worker.postMessage(first ? { ...job, settings: { ...job.settings, image: undefined }, time } : time)
        first = false
      } catch {
        fail()
      }
    }
  }
}

export function prepareStill(job: Still, signal: AbortSignal): Promise<ImageData | undefined> | undefined {
  if (signal.aborted) return
  const frames = artworkFrames(job)
  if (!frames) return
  return new Promise<ImageData | undefined>(resolve => {
    const cancel = () => finish()
    function finish(result?: ImageData) {
      signal.removeEventListener('abort', cancel)
      frames?.close()
      resolve(result)
    }
    signal.addEventListener('abort', cancel, { once: true })
    frames.paint(0, finish)
  })
}
