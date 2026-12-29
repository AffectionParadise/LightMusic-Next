import type { Local, State } from '../../shared/model'
import { MePlayer } from './mePlayer'

// 官网播放器使用独立时钟，生命周期结束前不接收主解码器的时钟与播放报告。
export function createProviderPlayback({
  s,
  dir,
  isExiting,
  open,
  refresh,
  broadcast,
  tick,
  playbackStarted,
  playbackFailure,
  recordListening,
  completedEpisode,
  advance
}: {
  s: State
  dir: string
  isExiting: () => boolean
  open: () => number
  refresh: () => void
  broadcast: (channel: string, value: unknown) => void
  tick: () => boolean
  playbackStarted: () => void
  playbackFailure: (reason: string) => void
  recordListening: (time: number, running: boolean) => void
  completedEpisode: () => void
  advance: () => void
}) {
  let mePlayer: MePlayer | undefined
  function closeMePlayer() {
    const previous = mePlayer
    mePlayer = undefined
    s.mePlayback = undefined
    previous?.close()
  }
  function start(track?: Local) {
    const id = String(track?.remote?.id ?? '')
    if (
      (track?.source !== 'ME' && track?.source !== 'XM') ||
      track.path ||
      track.video ||
      !/^[1-9]\d{0,19}$/.test(id)
    )
      return false
    const provider = track.source
    // 停用失败的媒体解码器，其延迟错误与时钟不得推进队列或覆盖来源进度。
    if (mePlayer) closeMePlayer()
    const token = open()
    s.mePlayback = 'loading'
    s.outputInfo = ''
    s.pcmSession = undefined
    const current = () => token === s.session && !!s.mePlayback && !isExiting()
    function finish(failed: boolean) {
      if (!current()) return
      closeMePlayer()
      if (failed) {
        playbackFailure(
          provider === 'XM'
            ? s.prefs.language === 'en'
              ? 'Unable to start the Ximalaya player. Try the source page.'
              : '喜马拉雅官网播放未能启动，请在原站检查该声音或重试'
            : s.prefs.language === 'en'
              ? 'Missevan playback unavailable. Check access on the source page.'
              : '猫耳授权播放不可用，请到原站核对收听权限或重试'
        )
        return
      }
      completedEpisode()
      s.deferred = true
      s.time = 0
      // 播完即停会保留队列条目和会话，需防止渲染端末次时钟覆盖状态重置的位置。
      broadcast('clock', { session: token, time: 0, duration: s.duration, bins: [], peak: 0 })
      advance()
    }
    try {
      mePlayer = new MePlayer(
        token,
        id,
        dir,
        {
          finish,
          clock(time, duration, running) {
            if (!mePlayer || !current()) return
            s.duration = duration
            const { a, b } = s.tools || {}
            if (s.playing && a != null && b != null && time >= b) {
              time = a
              s.time = a
              mePlayer.sync(s)
            }
            s.time = time
            if (running && s.playing && s.mePlayback === 'loading') {
              s.mePlayback = 'ready'
              playbackStarted()
            }
            recordListening(time, running)
            if (!tick()) broadcast('clock', { session: token, time, duration, bins: [], peak: 0 })
          }
        },
        provider,
        provider === 'XM' ? track.duration : 0
      )
      refresh()
    } catch {
      finish(true)
    }
    return true
  }
  function sync() {
    if (mePlayer && mePlayer.token !== s.session) closeMePlayer()
    mePlayer?.sync(s)
  }
  return {
    start,
    sync,
    close: closeMePlayer,
    get active() {
      return !!mePlayer
    }
  }
}
