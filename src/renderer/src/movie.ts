import type { Track } from '../../shared/model'
import type Hls from 'hls.js'
let instance: Hls | undefined
export function endStream() {
  instance?.destroy()
  instance = undefined
}
export async function attachStream(
  el: HTMLVideoElement,
  id: string,
  current: () => boolean,
  failed: () => void
) {
  const { default: Hls } = await import('hls.js')
  if (!current()) return
  if (!Hls.isSupported()) {
    failed()
    return
  }
  const loader = (instance = new Hls({ enableWorker: false, maxBufferLength: 40 }))
  loader.on(Hls.Events.ERROR, (_, err) => {
    if (err.fatal && current()) {
      endStream()
      if ((id.startsWith('QI-MV-') || id.startsWith('ME-')) && err.response?.code === 415) {
        el.src = 'light://media/' + id
        el.load()
        void el.play().catch(failed)
      } else failed()
    }
  })
  loader.on(Hls.Events.MEDIA_ATTACHED, () => loader.loadSource('light://hls/' + id + '/index.m3u8'))
  loader.attachMedia(el)
}
export function streamInfo() {
  return instance
}
let pending: AbortController | undefined
export function cancelProbe() {
  pending?.abort()
  pending = undefined
}
export async function available(t: Track) {
  cancelProbe()
  const req = (pending = new AbortController())
  return new Promise<boolean>((resolve, reject) => {
    const video = document.createElement('video')
    let probe: Hls | undefined
    const timer = setTimeout(() => finish(false), 13000)
    function finish(ok: boolean) {
      clearTimeout(timer)
      video.onloadedmetadata = video.onerror = null
      probe?.destroy()
      video.removeAttribute('src')
      video.load()
      if (pending === req) pending = undefined
      if (req.signal.aborted) reject(Error('cancel'))
      else resolve(ok)
    }
    req.signal.addEventListener('abort', () => finish(false), { once: true })
    video.preload = 'metadata'
    video.onloadedmetadata = () => finish(!!video.videoWidth)
    video.onerror = () => finish(false)
    if (t.format === 'M3U8') {
      void import('hls.js')
        .then(({ default: Hls }) => {
          if (req !== pending || req.signal.aborted) return
          if (!Hls.isSupported()) return finish(false)
          probe = new Hls({ enableWorker: false, maxBufferLength: 4 })
          probe.on(Hls.Events.ERROR, (_, err) => {
            if (err.fatal && t.source === 'QI' && err.response?.code === 415) {
              probe?.destroy()
              probe = undefined
              video.src = 'light://media/' + t.id + '?preview'
            } else if (err.fatal) finish(false)
          })
          probe.on(Hls.Events.MEDIA_ATTACHED, () =>
            probe?.loadSource('light://hls/' + t.id + '/index.m3u8')
          )
          probe.attachMedia(video)
        })
        .catch(() => finish(false))
    } else video.src = 'light://media/' + t.id + '?preview'
  })
}
