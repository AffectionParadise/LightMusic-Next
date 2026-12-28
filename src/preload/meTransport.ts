import { contextBridge } from 'electron'

// 官方播放器使用脱离文档的媒体元素，观察首次播放后立即恢复原生方法。本页不接入应用桥或 IPC。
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
        // 仅使用标准播放控制和计时，媒体源、许可及解码仍由网站管理。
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
