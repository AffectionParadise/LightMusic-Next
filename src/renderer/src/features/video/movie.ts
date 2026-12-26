import { dashTier } from '../../../../shared/bili'
import type { Track, Prefs } from '../../../../shared/model'
import { bufferGoal } from '../../../../core/hlsBuffer'
import type Hls from 'hls.js'
// A crossfade can have two MediaSource pipelines, with independent lifetimes.
type Stream = {
  loader?: Hls
  dashLevel?: number
  live?: boolean
  stats?: { kbps: number; ms: number; buffered: number; target: number; slow: boolean }
}
const streams = new WeakMap<HTMLVideoElement, Stream>()
export function streamStatus(el: HTMLVideoElement) {
  return streams.get(el)?.stats
}
export function streamInfo(el: HTMLVideoElement) {
  return streams.get(el)?.loader
}
export function switchDash(el: HTMLVideoElement, limit: number) {
  const stream = streams.get(el)
  const loader = stream?.loader
  if (!loader || !stream.dashLevel) return
  const qn = dashTier(
    loader.levels.map((v) => Number(v.name)),
    limit
  )
  if (!qn || stream.dashLevel === qn) return
  const level = loader.levels.findIndex((v) => v.name === String(qn))
  if (level < 0) return
  stream.dashLevel = qn
  // Keep the current fragment and the independent AAC buffer playing.
  if (el.paused) loader.currentLevel = level
  else loader.nextLevel = level
}
export function liveStream(el: HTMLVideoElement) {
  return !!streams.get(el)?.live
}
export function endStream(el: HTMLVideoElement) {
  const stream = streams.get(el)
  streams.delete(el)
  stream?.loader?.destroy()
}
export async function attachStream(
  el: HTMLVideoElement,
  id: string,
  shouldPlay: () => boolean,
  failed: () => void,
  settings: Pick<Prefs, 'bufferMiB' | 'bufferSeconds'>,
  session: string
) {
  endStream(el)
  const slot: Stream = {}
  streams.set(el, slot)
  const current = () => streams.get(el) === slot
  const suffix = '?session=' + encodeURIComponent(session)
  const dash = id.startsWith('BI-MV-')
  function progressive() {
    endStream(el)
    el.src = 'light://media/' + id + suffix
    el.load()
    if (shouldPlay())
      void el.play().catch((e) => {
        if (shouldPlay() && e.name !== 'AbortError') failed()
      })
  }
  try {
    const { default: Hls } = await import('hls.js')
    if (!current()) return
    if (!Hls.isSupported()) {
      if (dash) return progressive()
      throw Error()
    }
    const loader = (slot.loader = new Hls({
      autoStartLoad: !dash,
      enableWorker: false,
      maxBufferSize: settings.bufferMiB * 1048576,
      maxBufferLength: settings.bufferSeconds || 40,
      maxMaxBufferLength: settings.bufferSeconds || 600
    }))
    if (dash)
      loader.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!current()) return
        const first = loader.firstLevel
        slot.dashLevel = Number(loader.levels[first]?.name)
        loader.loadLevel = first
        loader.startLoad(-1)
      })
    loader.on(Hls.Events.LEVEL_LOADED, (_, data) => {
      slot.live = data.details.live
    })
    let slow = 0
    loader.on(Hls.Events.FRAG_BUFFERED, (_, data) => {
      const { frag, stats } = data
      if (!current() || frag.type !== 'main' || typeof frag.sn !== 'number' || !frag.duration) return
      const elapsed = stats.loading.end - stats.loading.start
      if (!(elapsed > 0 && stats.loaded > 0)) return
      const bitrate = loader.levels[frag.level]?.bitrate || (stats.loaded * 8) / frag.duration
      const bandwidth = loader.bandwidthEstimate || (stats.loaded * 8000) / elapsed
      const ratio = Math.min(bandwidth / bitrate, (frag.duration * 1000) / elapsed)
      let buffered = 0
      for (let i = 0; i < el.buffered.length; i++) {
        if (el.buffered.start(i) <= el.currentTime && el.buffered.end(i) > el.currentTime)
          buffered = el.buffered.end(i) - el.currentTime
      }
      const target = bufferGoal(settings.bufferSeconds, frag.duration, ratio, buffered)
      if (!slot.live) loader.config.maxBufferLength = target
      slow = ratio < 1.05 ? slow + 1 : 0
      slot.stats = {
        kbps: Math.round(bandwidth / 1000),
        ms: Math.round(elapsed),
        buffered,
        target: loader.config.maxBufferLength,
        slow: slow >= 2
      }
    })
    loader.on(Hls.Events.ERROR, (_, err) => {
      if (!err.fatal || !current()) return
      if ((dash || id.startsWith('QI-MV-') || id.startsWith('ME-')) && err.response?.code === 415)
        return progressive()
      endStream(el)
      failed()
    })
    loader.on(Hls.Events.MEDIA_ATTACHED, () => {
      if (current()) loader.loadSource('light://hls/' + id + '/index.m3u8' + suffix)
    })
    loader.attachMedia(el)
  } catch {
    if (current()) {
      endStream(el)
      failed()
    }
  }
}
let pending: AbortController | undefined
export function cancelProbe() {
  pending?.abort()
  pending = undefined
}
export async function available(t: Track, probeId: number) {
  cancelProbe()
  // A retry after changing resolution needs a fresh media request, even
  // when Chromium still has the previous failed probe for the same track.
  const preview = 'light://media/' + t.id + '?preview=' + probeId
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
              video.src = preview
            } else if (err.fatal) finish(false)
          })
          probe.on(Hls.Events.MEDIA_ATTACHED, () =>
            probe?.loadSource('light://hls/' + t.id + '/index.m3u8')
          )
          probe.attachMedia(video)
        })
        .catch(() => finish(false))
    } else video.src = preview
  })
}
