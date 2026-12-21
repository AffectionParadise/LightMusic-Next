import { SleepClock, blocksTransition, secondsToEnd, type SleepReason } from '../../core/sleepClock'
import type { State } from '../../shared/model'
import type { ToolCommand } from '../../shared/playbackTools'

export class PlaybackSleep {
  private loop?: { key: string; a: number; b: number }
  private buffering = false
  private leaving = false
  readonly clock = new SleepClock(
    (pause) => {
      if (pause) this.stopped()
      else {
        if (this.plan.waitingKey) this.exitLoop()
        this.sync()
      }
      this.refresh()
    },
    () => this.state().playing,
    () => {
      const s = this.state()
      return {
        key: s.current,
        reliable:
          !s.tools?.live &&
          !this.buffering &&
          !s.deferred &&
          !s.error &&
          s.duration > 0 &&
          Number.isFinite(s.duration) &&
          s.startedSession === s.session
      }
    },
    () => performance.now()
  )
  constructor(
    private state: () => State,
    private refresh: () => void,
    private quit: () => void
  ) {}
  get plan() {
    return this.clock.plan
  }
  get blocked() {
    const s = this.state()
    return blocksTransition(
      this.plan,
      secondsToEnd(s.duration, s.time, s.tools?.notes.speed || s.prefs.speed)
    )
  }
  private sync() {
    const t = this.state().tools
    if (!t) return
    const p = this.plan
    t.sleepId = p.sleepId
    t.sleepMode = p.sleepMode
    t.sleepSource = p.sleepSource
    t.timer = p.timer
    t.finishTrack = p.finishTrack
    t.remainingTracks = p.remainingTracks
    t.waitingKey = p.waitingKey
    t.latest = p.latest
    t.fadeSeconds = p.fadeSeconds
    t.quitAfter = p.quitAfter
    t.sleepResult = this.clock.result
    t.restoreLoop = !p.sleepId && this.loop?.key === t.key
  }
  private exitLoop() {
    const t = this.state().tools
    if (t && t.a != null && t.b != null) {
      this.loop = { key: t.key, a: t.a, b: t.b }
      t.a = t.b = undefined
    }
  }
  changeLoop() {
    this.loop = undefined
    this.sync()
  }
  private stopped() {
    const s = this.state()
    s.playing = false
    if (s.tools) s.tools.stopAt = undefined
    this.loop = undefined
    this.sync()
    if (this.clock.result?.quit && !this.leaving) {
      this.leaving = true
      // Let the final state reach the output and the current IPC call return.
      setImmediate(() => this.quit())
    }
  }
  end(reason: SleepReason) {
    if (!this.clock.complete(reason)) return false
    this.stopped()
    return true
  }
  boundary() {
    if (this.clock.boundary()) {
      this.stopped()
      return true
    }
    this.sync()
    return false
  }
  select(key: string, play: boolean, requested: boolean) {
    if (this.leaving) return false
    const p = this.plan
    this.buffering = false
    if (!key) {
      this.loop = undefined
      this.clock.cancel()
      return false
    }
    if (p.waitingKey && p.waitingKey !== key) {
      this.end(requested && play ? 'changed' : 'skipped')
      return play && requested
    }
    if (key !== this.state().tools?.key || play) this.dismiss()
    return play
  }
  attach() {
    if (this.loop?.key !== this.state().tools?.key) this.loop = undefined
    if (this.state().tools?.live) this.liveStream()
    this.sync()
  }
  dismiss() {
    if (!this.clock.result) return
    this.clock.result = undefined
    this.sync()
  }
  sample(live: boolean, buffering: boolean) {
    this.buffering = buffering
    const s = this.state()
    if (!live || !s.tools || s.tools.live) return false
    s.tools.live = true
    this.liveStream()
    this.sync()
    this.refresh()
    return true
  }
  private liveStream() {
    if (this.plan.remainingTracks) this.end('live')
    else if (this.plan.finishTrack) {
      this.plan.finishTrack = false
      this.plan.latest = undefined
      this.plan.sleepMode = this.plan.sleepMode === 'finish' ? 'duration' : 'at'
    }
  }
  command(c: ToolCommand) {
    const s = this.state()
    const t = s.tools!
    const cn = (zh: string, en: string) => (s.prefs.language === 'en' ? en : zh)
    const { label, value, sleep } = c
    const p = this.plan
    const stale = cn('定时已变更，请重新确认', 'Timer changed. Check the new plan.')
    if (sleep?.id != null && sleep.id !== (p.sleepId ?? 0)) return stale
    if (label === 'restore') {
      if (!this.loop || this.loop.key !== t.key || p.sleepId) return stale
      t.a = this.loop.a
      t.b = this.loop.b
      this.loop = undefined
    } else if (label === 'dismiss') {
      this.dismiss()
    } else if (label === 'extend' || label === 'pause') {
      if (!p.sleepId || sleep?.id !== p.sleepId) return stale
      if (label === 'pause') this.end('now')
      else if (!this.clock.extend(p.sleepId))
        return cn(
          '无法延时，请检查截止时间和最晚暂停时间',
          'Cannot extend beyond the timer limit or cutoff.'
        )
    } else {
      const byEnd = label === 'tracks' || label === 'current'
      if (t.live && (byEnd || label === 'finish' || label === 'at-end'))
        return cn('直播没有固定结尾，请按时间暂停', 'Live streams have no fixed end. Use a time limit.')
      if (byEnd && t.b != null && !sleep?.exitLoop)
        return cn('请在定时停止面板确认退出区间循环', 'Confirm leaving the loop in Sleep timer.')
      if (value == null || !this.clock.schedule(value, label, sleep))
        return cn('数量或时间无效，请重新确认', 'Invalid count or time. Check the plan.')
      if (byEnd) this.exitLoop()
    }
    this.sync()
    return ''
  }
}
