import { active, type Bridge, type Clock, type State } from '../../../shared/model'
import { artworkDimensions, systemArtworkURL } from '../../../shared/mediaSession'

async function systemArtwork(src: string, size: string, signal: AbortSignal): Promise<MediaImage | undefined> {
  const response = await fetch(src, {
    credentials: 'omit', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(10000)])
  })
  if (!response.ok || Number(response.headers.get('content-length')) > 16 * 1024 * 1024) return
  const bytes = await response.blob()
  if (signal.aborted || bytes.size > 16 * 1024 * 1024) return
  const image = await createImageBitmap(bytes)
  try {
    const dimensions = artworkDimensions(image.width, image.height, size)
    if (!dimensions || signal.aborted) return
    const canvas = Object.assign(document.createElement('canvas'), dimensions)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(image, 0, 0, dimensions.width, dimensions.height)
    const data = canvas.toDataURL('image/jpeg', .9)
    if (data.length > 5_600_000) return
    return { src: data, sizes: dimensions.width + 'x' + dimensions.height, type: 'image/jpeg' }
  } finally {
    image.close()
  }
}

// One owner per playback window. The OS may expose only a subset of the actions.
export function systemMedia(api: Bridge, element: () => HTMLMediaElement) {
  const session = navigator.mediaSession
  let current: State | undefined
  let identity = ''
  let last = 0
  let remoteTime = 0
  let cover: AbortController | undefined
  const native = () => current?.mediaBackend === 'native' || current?.mediaBackend === 'starting'
  const position = () => (current?.mePlayback ? remoteTime : element().currentTime)
  const actions: MediaSessionAction[] = []
  function action(key: MediaSessionAction, handler: MediaSessionActionHandler) {
    try {
      session.setActionHandler(key, (options) => {
        if (!native() && current && active(current)) handler(options)
      })
      actions.push(key)
    } catch {
      /* unsupported host */
    }
  }
  function seek(time: number) {
    if (!current || !Number.isFinite(time)) return
    void api.send({ type: 'seek', time: Math.max(0, time), session: current.session })
  }
  if (session) {
    action('play', () => {
      if (!current?.playing) void api.send({ type: 'toggle' })
    })
    action('pause', () => {
      if (current?.playing) void api.send({ type: 'toggle' })
    })
    action('previoustrack', () => void api.send({ type: 'previous' }))
    action('nexttrack', () => void api.send({ type: 'next' }))
    action('seekto', (e) => seek(e.seekTime ?? 0))
    action('seekforward', (e) => seek(position() + (e.seekOffset || 10)))
    action('seekbackward', (e) => seek(position() - (e.seekOffset || 10)))
  }
  return {
    update(s: State) {
      current = s
      remoteTime = s.time
      if (!session) return
      const t = native() ? undefined : active(s)
      const info =
        t && !s.prefs.privateControls ? { title: t.title, artist: t.artist, album: t.album } : null
      const size = s.prefs.systemMediaCover
      const src = info && systemArtworkURL(t?.cover, size)
      const next = JSON.stringify([s.session, info, src, size])
      if (identity !== next) {
        cover?.abort()
        identity = next
        session.metadata = info ? new MediaMetadata(info) : null
        session.setPositionState?.()
        if (info && src) {
          const request = cover = new AbortController()
          void systemArtwork(src, size, request.signal).then(artwork => {
            if (artwork && identity === next && !request.signal.aborted)
              session.metadata = new MediaMetadata({ ...info, artwork: [artwork] })
          }).catch(() => { /* Preserve transport and text when artwork cannot be decoded. */ })
        }
      }
      session.playbackState = !t ? 'none' : s.playing ? 'playing' : 'paused'
    },
    clock(remote?: Clock) {
      if (remote) remoteTime = remote.time
      if (!session || !current || native() || current.prefs.privateControls || performance.now() - last < 1000) return
      const { duration, currentTime, playbackRate } = remote
        ? {
            duration: remote.duration,
            currentTime: remote.time,
            playbackRate: current.tools?.notes.speed || current.prefs.speed
          }
        : element()
      if (!Number.isFinite(duration) || duration <= 0 || currentTime > duration || currentTime < 0) return
      last = performance.now()
      try {
        session.setPositionState?.({ duration, position: currentTime, playbackRate })
      } catch {
        /* changing stream */
      }
    },
    dispose() {
      cover?.abort()
      if (!session) return
      for (const key of actions) session.setActionHandler(key, null)
      session.metadata = null
      session.playbackState = 'none'
    }
  }
}
