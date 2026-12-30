import type { BrowserWindow } from 'electron'
import { active } from '../../shared/model'
import { isXmLive } from '../../shared/ximalaya'
import { ask } from '../decision'
import type { Library } from '../library/library'
import type { PlaybackSleep } from './playbackSleep'

type TransportOptions = {
  lib: Pick<Library, 's' | 'data' | 'listening' | 'historyBook' | 'later'>
  sleep: PlaybackSleep
  unavailable: () => boolean
  external: () => boolean
  interrupt: () => void
  beforeSeek: () => void
  clearTrack: () => void
  refresh: () => void
  bring: () => void
}

// 只持有用户操作产生的等待。队列顺序、轨道装载和输出端点仍由播放会话管理。
export function createSessionTransport({
  lib, sleep, unavailable, external, interrupt, beforeSeek, clearTrack, refresh, bring
}: TransportOptions) {
  const s = lib.s
  let decision: AbortController | undefined
  let fade: { timer: NodeJS.Timeout; finish: () => void } | undefined

  function cancel() {
    decision?.abort()
    decision = undefined
    if (!fade) return
    clearTimeout(fade.timer)
    fade.finish()
    fade = undefined
    s.stopping = false
  }

  async function allowLive(id: string, wanted = () => true) {
    if (unavailable() || !wanted()) return false
    const plan = sleep.plan
    const recording = lib.data[id]
    if (!plan.remainingTracks || plan.waitingKey || !isXmLive(recording)) return true
    decision?.abort()
    const request = new AbortController()
    decision = request
    const { session } = s
    const en = s.prefs.language === 'en'
    try {
      bring()
      const answer = await ask({
        kind: 'warning',
        title: en ? 'Live streams do not count as tracks' : '直播不计曲数',
        description: en
          ? 'Use a 30-minute timer or cancel the timer to play this stream.'
          : '可改为 30 分钟倒计时，或取消定时再播放直播。',
        confirm: en ? 'Use 30 minutes' : '改用 30 分钟',
        alternate: en ? 'Cancel timer and play' : '取消定时并播放'
      }, request.signal)
      // 确认会改变现有定时计划，必须在写入前验证，不能等调用者准备播放时才检查。
      if (decision !== request || unavailable() || !wanted() || session !== s.session ||
          plan !== sleep.plan || recording !== lib.data[id] || !isXmLive(recording) ||
          (answer !== 'confirm' && answer !== 'alternate')) return false
      const error = sleep.command({
        type: 'playbackTools', session, action: 'sleep', value: answer === 'confirm' ? 30 : 0,
        sleep: { id: plan.sleepId, quitAfter: plan.quitAfter, fadeSeconds: plan.fadeSeconds }
      })
      if (error) return false
      refresh()
      return true
    } finally {
      if (decision === request) decision = undefined
    }
  }

  async function stop() {
    if (unavailable() || !active(s) || active(s)?.video || s.stopping) return ''
    cancel()
    const session = s.session
    if (s.prefs.fadeStop && s.playing) {
      s.stopping = true
      interrupt()
      let finish!: () => void
      const ready = new Promise<void>(resolve => { finish = resolve })
      const task = { timer: setTimeout(finish, s.prefs.stopFadeMs + 20), finish }
      fade = task
      refresh()
      await ready
      // 拖动后再次停止时会话号可以相同，迟到的计时器只能结束自己发起的淡出。
      if (fade !== task) return ''
      fade = undefined
      if (session !== s.session || !s.stopping || unavailable()) return ''
    }
    lib.historyBook.finish('stopped')
    clearTrack()
    refresh()
    return ''
  }

  function seekInSession(main: BrowserWindow, session: number, time: number) {
    if (unavailable() || session !== s.session || !Number.isFinite(time) || !(s.duration > 0)) return
    beforeSeek()
    if (s.stopping) {
      cancel()
      s.stopping = false
      refresh()
    }
    lib.listening.resetClock()
    s.time = Math.min(s.duration, Math.max(0, time))
    if (!external()) main.webContents.send('seek', { time: s.time, session })
    if (sleep.plan.timer) refresh()
    return true
  }

  function seek(main: BrowserWindow, session: number, time: number) {
    // 正常播放由解码器确认进度，额外发送整份快照会提前重建歌词树。
    const clockOnly = s.playing && s.startedSession === s.session && !s.stopping && !s.deferred &&
      !s.error && !s.handoff && !external() && !active(s)?.video && !sleep.plan.timer &&
      s.prefs.output === 'browser' && s.prefs.transition === 'normal'
    if (!seekInSession(main, session, time)) return ''
    if (clockOnly) lib.later('refresh')
    else refresh()
    return ''
  }
  return { allowLive, seekInSession, seek, stop, cancel }
}
