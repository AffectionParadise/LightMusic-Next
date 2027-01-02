import type { State } from '../../../shared/model'
import { seekBuffer } from './seekBuffer'
import { attachStream, streamInfo } from './videoStream'

type Playback = {
  current: () => HTMLVideoElement
  started: () => boolean
  waitingOutput: () => boolean
  rememberPosition: () => void
  position: () => number
  play: () => void
  fail: (message: string) => void
}

// 一个播放会话只能有一次待重连任务。直播重取清单，点播保留最后一次定位。
export function streamRecovery(
  playback: Playback,
  engine: { waiting: boolean; attempt: number; record: (event: 'retry') => void }
) {
  let session = -1
  let network = false, live = false, playing = false
  let cap = 2, timeout = 15000, retry = 0
  let reconnect = 0, stall = 0, startupUntil = 0
  let openLive: (() => void) | undefined
  let retryManifest: (() => void) | undefined
  let connection = 0

  function cancelTimers() {
    clearTimeout(stall)
    clearTimeout(reconnect)
    reconnect = 0
    engine.waiting = false
  }

  function update(s: State, changed: boolean, online: boolean, broadcast: boolean) {
    session = s.session
    playing = s.playing
    network = online
    live = broadcast
    cap = s.prefs.connectionRetries
    timeout = s.prefs.mediaTimeout * 1000
    if (changed || !playing) cancelTimers()
    if (changed) {
      connection++
      retryManifest = openLive = undefined
      engine.attempt = retry = 0
    }
  }

  function resumeLive() {
    if (!live || !playing || !reconnect || !openLive) return
    clearTimeout(reconnect)
    reconnect = 0
    openLive()
  }
  window.addEventListener('online', resumeLive)

  function retryStream() {
    const restartLive = live && openLive && cap > 0
    if (!playing || (!restartLive && (!network || retry >= cap))) return false
    if (reconnect) return !!restartLive
    clearTimeout(stall)
    engine.record('retry')
    engine.attempt = ++retry
    if (restartLive) {
      engine.waiting = true
      reconnect = window.setTimeout(resumeLive, Math.min(8000, 800 * 2 ** Math.min(4, retry - 1)))
      return true
    }
    playback.rememberPosition()
    reconnect = window.setTimeout(() => {
      reconnect = 0
      const media = playback.current()
      const loader = streamInfo(media)
      // load() 会分离媒体源并使对象网址失效。
      if (loader) {
        loader.stopLoad()
        loader.startLoad(live ? -1 : playback.position())
      } else {
        media.load()
        seekBuffer.bind(session, media)
      }
      monitor(true)
      playback.play()
    }, retry * 600)
    return true
  }

  function monitor(startup = false) {
    // 大块 ID3 数据可能超过一个空闲周期，持续发送无法解码的数据也不能无限延期。
    if (startup) startupUntil = performance.now() + Math.min(timeout * 4, 120000)
    clearTimeout(stall)
    if (network && playing && !reconnect)
      stall = window.setTimeout(() => {
        const media = playback.current()
        if (playing && media.readyState < 3 && !media.ended && !retryStream())
          playback.fail('媒体缓冲超时')
      }, playback.started() ? timeout : Math.min(timeout, Math.max(0, startupUntil - performance.now())))
  }

  function open(id: string, prefs: State['prefs']) {
    const media = playback.current()
    media.removeAttribute('src')
    media.load()
    function attach() {
      // 暂停再恢复、网络恢复都可能在会话号不变时替换连接。
      const owner = ++connection
      if (live) monitor(true)
      void attachStream(
        media, id,
        () => connection === owner && playing && !playback.waitingOutput(),
        () => {
          if (connection !== owner) return
          connection++
          if (!playing) {
            if (!live) retryManifest = attach
            return
          }
          if (!live || !retryStream()) playback.fail('HLS 播放失败')
        },
        prefs, String(session)
      ).then(() => {
        if (connection === owner && playing && !reconnect) playback.play()
      })
    }
    if (live) openLive = attach
    attach()
  }

  function prepareStart(retry: boolean, epoch: number) {
    const media = playback.current()
    if (retry && media.error && network && !live) {
      // Chromium 可能复用暂停时失败的响应。重试保留会话与进度，换用新的资源地址。
      if (media.src.startsWith('light://media/')) {
        const address = new URL(media.src)
        address.searchParams.set('resume', String(epoch))
        media.src = address.href
      }
      media.load()
      seekBuffer.bind(session, media)
    }
    monitor(true)
  }

  function resume(start: boolean) {
    if (start && retryManifest) {
      const reopen = retryManifest
      retryManifest = undefined
      reopen()
      return true
    }
    if (live) {
      const media = playback.current()
      const loader = streamInfo(media)
      if (!playing) loader?.stopLoad()
      else if (start && (!loader || media.error || media.ended)) openLive?.()
      else if (start && loader) {
        loader.startLoad(-1)
        const edge = loader.liveSyncPosition
        if (edge != null && Number.isFinite(edge)) media.currentTime = edge
      }
    }
    return false
  }

  return {
    update, monitor, retryStream, open, resume, prepareStart,
    get reconnecting() { return !!reconnect },
    stopMonitor() { clearTimeout(stall) },
    onPlaying() {
      if (live && playing) {
        clearTimeout(reconnect)
        reconnect = retry = engine.attempt = 0
      } else if (playing && reconnect) {
        // 点播可能在重连退避期间恢复。取消尚未执行的重载，避免回跳到断流处并白白消耗重试次数。
        const media = playback.current()
        if (media.readyState >= 3 && !media.error && !media.paused && !media.ended) {
          clearTimeout(reconnect)
          reconnect = 0
          retry--
          engine.attempt = retry
        }
      }
      engine.waiting = false
      clearTimeout(stall)
    },
    close() {
      window.removeEventListener('online', resumeLive)
      connection++
      playing = false
      cancelTimers()
      retryManifest = openLive = undefined
    }
  }
}
