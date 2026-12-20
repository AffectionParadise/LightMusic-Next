import { contextBridge } from 'electron'

// The official player uses a detached media element. Observe its first play
// and immediately restore the native method. No app bridge or IPC in this page.
if (
  (location.origin === 'https://www.missevan.com' && location.pathname === '/sound/player') ||
  (location.origin === 'https://www.ximalaya.com' && /^\/sound\/[1-9]\d{0,19}$/.test(location.pathname))
) {
  contextBridge.executeInMainWorld({
    func: () => {
      const nativePlay = HTMLMediaElement.prototype.play
      const xm = location.origin === 'https://www.ximalaya.com'
      const id = new URL(location.href).searchParams.get('id')
      function bind(media: HTMLMediaElement) {
        let ended = false
        let requested = true
        let failed = false
        media.addEventListener(
          'ended',
          () => {
            ended = true
          },
          { once: true }
        )
        // Only standard playback controls and timing. The site retains the
        // media source and handles its own license and decoding.
        Object.defineProperty(window, Symbol.for('lm.me.transport'), {
          value(playing: boolean, volume: number, rate: number, seek: number | null) {
            if (ended || media.ended) return 'ended'
            if (media.error || failed) return 'failed'
            if (!media.readyState || !Number.isFinite(media.duration)) return null
            const item = document.getElementById('pld-sound-' + id)
            if (xm) {
              const playing = document.querySelector<HTMLAnchorElement>('.xm-player .fm-title')
              if (!playing || playing.origin !== location.origin || playing.pathname !== location.pathname)
                return null
            } else if (!item?.classList.contains('pld-sound-active')) return null
            if (media.volume !== volume) media.volume = volume
            if (Math.abs(media.playbackRate - rate) > 0.001) media.playbackRate = rate
            if (!playing && !media.paused) media.pause()
            if (seek !== null) media.currentTime = Math.min(seek, media.duration)
            if (playing && !requested && media.paused && !media.ended)
              void nativePlay.call(media).catch(() => {
                if (requested) failed = true
              })
            requested = playing
            return [
              media.currentTime,
              media.duration,
              !media.paused && !media.seeking && media.readyState >= 2
            ]
          }
        })
      }
      HTMLMediaElement.prototype.play = function () {
        if (!(this instanceof HTMLMediaElement)) return nativePlay.call(this)
        HTMLMediaElement.prototype.play = nativePlay
        bind(this)
        return nativePlay.call(this)
      }
    }
  })
}
