import { active, type Bridge, type Clock, type State } from '../../../shared/model'

// One owner per playback window. The OS may expose only a subset of the actions.
export function systemMedia(api: Bridge, element: () => HTMLMediaElement) {
  const session = navigator.mediaSession
  let current: State | undefined
  let identity = ''
  let last = 0
  let remoteTime = 0
  const position = () => (current?.mePlayback ? remoteTime : element().currentTime)
  const actions: MediaSessionAction[] = []
  function action(key: MediaSessionAction, handler: MediaSessionActionHandler) {
    try {
      session.setActionHandler(key, (options) => {
        if (current && active(current)) handler(options)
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
      const t = active(s)
      const info =
        t && !s.prefs.privateControls ? { title: t.title, artist: t.artist, album: t.album } : null
      const next = JSON.stringify(info)
      if (identity !== next) {
        identity = next
        session.metadata = info ? new MediaMetadata(info) : null
        session.setPositionState?.()
      }
      session.playbackState = !t ? 'none' : s.playing ? 'playing' : 'paused'
    },
    clock(remote?: Clock) {
      if (remote) remoteTime = remote.time
      if (!session || !current || current.prefs.privateControls || performance.now() - last < 1000) return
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
      if (!session) return
      for (const key of actions) session.setActionHandler(key, null)
      session.metadata = null
      session.playbackState = 'none'
    }
  }
}
