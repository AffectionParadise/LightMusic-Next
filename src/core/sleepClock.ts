export type SleepPlan = {
  timer?: number
  finishTrack?: boolean
  remainingTracks?: number
}

export function wallTime(value: string, now = new Date()) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return
  const [h, m] = value.split(':').map(Number)
  const next = new Date(now)
  next.setHours(h, m, 0, 0)
  if (+next <= +now) next.setDate(next.getDate() + 1)
  return +next
}

export function timerLabel(plan: SleepPlan, en: boolean, now = Date.now()) {
  if (plan.remainingTracks) {
    if (plan.remainingTracks === 1) return en ? 'End of track' : '本曲结束'
    return en ? plan.remainingTracks + ' tracks left' : '剩余 ' + plan.remainingTracks + ' 首'
  }
  if (!plan.timer) return ''
  const seconds = Math.max(0, Math.ceil((plan.timer - now) / 1000))
  const pad = (v: number) => String(v).padStart(2, '0')
  return (
    (seconds >= 3600 ? Math.floor(seconds / 3600) + ':' : '') +
    pad(Math.floor(seconds / 60) % 60) +
    ':' +
    pad(seconds % 60)
  )
}

// Only the main process owns the deadline. The renderer may be hidden or throttled.
export class SleepClock {
  plan: SleepPlan = {}
  private handle?: ReturnType<typeof setTimeout>
  constructor(
    private notify: (pause: boolean) => void,
    private isPlaying: () => boolean
  ) {}
  cancel() {
    clearTimeout(this.handle)
    this.plan = {}
  }
  schedule(value: number, mode?: string) {
    const now = Date.now()
    if (!Number.isSafeInteger(value) || value < 0) return
    if (!value) {
      this.cancel()
      return
    }
    if (mode === 'tracks') {
      if (value > 99) return
      this.cancel()
      this.plan = { remainingTracks: value }
      return
    }
    const at = mode === 'at' || mode === 'at-end'
    const timer = at ? value : now + value * 60000
    if (timer <= now || timer - now > (at ? 25 : 24) * 3600000) return
    this.cancel()
    this.plan = { timer, finishTrack: mode === 'at-end' || mode === 'finish' }
    this.check()
  }
  check() {
    const { timer, finishTrack } = this.plan
    if (!timer) return
    clearTimeout(this.handle)
    const left = timer - Date.now()
    if (left > 0) {
      this.handle = setTimeout(() => this.check(), Math.min(left, 15000))
      return
    }
    const complete = finishTrack && this.isPlaying()
    this.plan = complete ? { remainingTracks: 1 } : {}
    this.notify(!complete)
  }
  boundary() {
    // An end event can arrive before a delayed timer callback on wake.
    if (this.plan.timer && this.plan.timer <= Date.now()) {
      this.cancel()
      return true
    }
    const left = this.plan.remainingTracks
    if (!left) return false
    this.plan = left === 1 ? {} : { remainingTracks: left - 1 }
    return left === 1
  }
}
