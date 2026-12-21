export type SleepMode = 'duration' | 'finish' | 'at' | 'at-end' | 'tracks' | 'current'
export type SleepOptions = {
  sleepSource?: 'panel' | 'command'
  latest?: number
  fadeSeconds?: 0 | 15 | 30
  quitAfter?: boolean
}
export type SleepPlan = SleepOptions & {
  sleepId?: number
  sleepMode?: SleepMode
  timer?: number
  finishTrack?: boolean
  remainingTracks?: number
  waitingKey?: string
}
export type SleepReason =
  | 'time'
  | 'track'
  | 'limit'
  | 'unavailable'
  | 'wake'
  | 'chapter'
  | 'skipped'
  | 'changed'
  | 'failed'
  | 'empty'
  | 'live'
  | 'now'
export type SleepResult = { reason: SleepReason; at: number; quit?: boolean }
export const fiveMinutes = 300000
export const sleepDay = 86400000

// Date.setHours picks the first occurrence in a fold and normalizes a missing
// local time. Verify the fields and also consider the second occurrence.
function occurrences(day: Date, h: number, m: number) {
  const start = new Date(day)
  start.setHours(h, m, 0, 0)
  if (start.getHours() !== h || start.getMinutes() !== m || start.getDate() !== day.getDate()) return []
  const next = new Date(start)
  next.setDate(next.getDate() + 1)
  const offset = next.getTimezoneOffset() - start.getTimezoneOffset()
  const second = new Date(+start + offset * 60000)
  return offset > 0 && second.getHours() === h && second.getMinutes() === m ? [+start, +second] : [+start]
}

export function wallTime(value: string, now = new Date()) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return
  const [h, m] = value.split(':').map(Number)
  const times = occurrences(now, h, m)
  const today = times.find((t) => t > +now)
  if (today || (!times.length && h * 60 + m > now.getHours() * 60 + now.getMinutes())) return today
  const tomorrow = new Date(now)
  tomorrow.setDate(now.getDate() + 1)
  return occurrences(tomorrow, h, m)[0]
}

const pad = (v: number) => String(v).padStart(2, '0')
export const localClock = (date: Date) => pad(date.getHours()) + ':' + pad(date.getMinutes())
export function sleepTime(value: number, en: boolean, now = Date.now()) {
  const date = new Date(value)
  const ref = new Date(now)
  const today = date.toDateString() === ref.toDateString()
  ref.setDate(ref.getDate() + 1)
  const day = today
    ? en
      ? 'Today'
      : '今天'
    : date.toDateString() === ref.toDateString()
      ? en
        ? 'Tomorrow'
        : '明天'
      : date.toLocaleDateString(en ? 'en' : 'zh-CN')
  const repeated = occurrences(date, date.getHours(), date.getMinutes()).length > 1
  return (
    day +
    ' ' +
    localClock(date) +
    (repeated
      ? ' (UTC' +
        (date.getTimezoneOffset() <= 0 ? '+' : '−') +
        Math.abs(date.getTimezoneOffset()) / 60 +
        ')'
      : '')
  )
}

export function timerLabel(plan: SleepPlan, en: boolean, now = Date.now(), compact = false) {
  if (plan.waitingKey) return en ? 'End of track' : '本曲结束'
  const n = plan.remainingTracks
  if (n) return en ? n + (n === 1 ? ' track left' : ' tracks left') : '剩余 ' + n + ' 首'
  if (!plan.timer) return ''
  const seconds = Math.max(0, Math.ceil((plan.timer - now) / 1000))
  if (compact) return Math.ceil(seconds / 60) + (en ? ' min' : ' 分钟')
  return (
    (seconds >= 3600 ? Math.floor(seconds / 3600) + ':' : '') +
    pad(Math.floor(seconds / 60) % 60) +
    ':' +
    pad(seconds % 60)
  )
}

export function canExtend(p: SleepPlan, now = Date.now()) {
  const from = p.waitingKey ? now : p.timer
  if (from == null || (!p.waitingKey && from <= now)) return false
  return from + fiveMinutes - now <= sleepDay && (!p.latest || from + fiveMinutes < p.latest)
}

export function secondsToEnd(duration: number, position: number, speed: number) {
  return duration > 0 && Number.isFinite(duration) && speed > 0
    ? Math.max(0, duration - position) / speed
    : undefined
}
export function blocksTransition(plan: SleepPlan, left: number | undefined, now = Date.now()) {
  return (
    !!plan.waitingKey ||
    plan.remainingTracks === 1 ||
    (!!plan.timer && (left == null || plan.timer <= now + left * 1000))
  )
}

export function sleepFade(plan: SleepPlan, left: number | undefined, now = Date.now()) {
  if (!plan.fadeSeconds) return 1
  const deadline = plan.timer ?? plan.latest
  const time = deadline == null ? Infinity : (deadline - now) / 1000
  const tail =
    plan.waitingKey || plan.remainingTracks === 1 || (plan.finishTrack && left != null && time <= left)
  const seconds = tail
    ? Math.min(left ?? Infinity, plan.latest ? (plan.latest - now) / 1000 : Infinity)
    : plan.finishTrack
      ? Infinity
      : time
  return Math.max(0, Math.min(1, seconds / plan.fadeSeconds))
}

type SleepTarget = { key: string; reliable: boolean }
// The main process owns one timer. Its identity survives an extension but
// changes on replacement. Each callback additionally captures its own plan.
export class SleepClock {
  plan: SleepPlan = {}
  result?: SleepResult
  private serial = 0
  private handle?: ReturnType<typeof setTimeout>
  private elapsedEnd?: number
  private suspended?: { wall: number; elapsed: number }
  constructor(
    private notify: (pause: boolean) => void,
    private isPlaying: () => boolean,
    private target: () => SleepTarget = () => ({ key: 'current', reliable: true }),
    private elapsed = () => Date.now()
  ) {}
  cancel() {
    clearTimeout(this.handle)
    this.elapsedEnd = undefined
    this.plan = {}
    this.result = undefined
  }
  complete(reason: SleepReason) {
    if (!this.plan.sleepId) return false
    const quit = this.plan.quitAfter && ['time', 'track', 'limit', 'unavailable', 'wake'].includes(reason)
    this.cancel()
    this.result = { reason, at: Date.now(), quit }
    return true
  }
  schedule(value: number, label = '', options: SleepOptions = {}) {
    const now = Date.now()
    if (!Number.isSafeInteger(value) || value < 0) return false
    if (!value && !label) {
      this.cancel()
      return true
    }
    const mode = label || 'duration'
    if (
      !value ||
      (mode !== 'duration' &&
        mode !== 'finish' &&
        mode !== 'at' &&
        mode !== 'at-end' &&
        mode !== 'tracks' &&
        mode !== 'current')
    )
      return false
    const { latest, fadeSeconds, quitAfter } = options
    if (fadeSeconds != null && ![0, 15, 30].includes(fadeSeconds)) return false
    const plan: SleepPlan = {
      sleepMode: mode,
      sleepSource: options.sleepSource ?? 'command',
      latest,
      fadeSeconds,
      quitAfter
    }
    if (mode === 'tracks' || mode === 'current') {
      if (value > 99 || (mode === 'current' && (value !== 1 || !this.target().key))) return false
      plan.remainingTracks = value
      if (mode === 'current') plan.waitingKey = this.target().key
    } else {
      const at = mode === 'at' || mode === 'at-end'
      plan.timer = at ? value : now + value * 60000
      if (plan.timer <= now || plan.timer - now > (at ? 25 * 3600000 : sleepDay)) return false
      plan.finishTrack = mode === 'at-end' || mode === 'finish'
    }
    if (
      latest != null &&
      (!Number.isSafeInteger(latest) ||
        !(plan.finishTrack || plan.waitingKey) ||
        latest <= (plan.timer ?? now) ||
        latest - now > 49 * 3600000)
    )
      return false
    this.cancel()
    this.plan = { ...plan, sleepId: ++this.serial }
    if (mode === 'duration' || mode === 'finish') this.elapsedEnd = this.elapsed() + value * 60000
    this.check()
    return true
  }
  extend(id: number) {
    const p = this.plan
    const now = Date.now()
    if (!id || id !== p.sleepId || !canExtend(p, now)) return false
    const timer = (p.timer ?? now) + fiveMinutes
    if (p.waitingKey) {
      this.plan = {
        sleepId: id,
        sleepSource: p.sleepSource,
        timer,
        sleepMode: 'duration',
        fadeSeconds: p.fadeSeconds,
        quitAfter: p.quitAfter,
        latest: p.latest
      }
      this.elapsedEnd = this.elapsed() + fiveMinutes
    } else {
      this.plan = { ...p, timer }
      if (this.elapsedEnd != null) this.elapsedEnd += fiveMinutes
    }
    this.check()
    return true
  }
  suspend() {
    this.suspended = { wall: Date.now(), elapsed: this.elapsed() }
  }
  resume() {
    const start = this.suspended
    this.suspended = undefined
    if (start && this.elapsedEnd != null) {
      // Some platforms stop the monotonic clock while suspended.
      this.elapsedEnd -= Math.max(0, Date.now() - start.wall - (this.elapsed() - start.elapsed))
    }
    this.check(true)
  }
  private dueIn() {
    const { timer, latest } = this.plan
    return Math.min(
      (latest ?? Infinity) - Date.now(),
      this.elapsedEnd != null ? this.elapsedEnd - this.elapsed() : (timer ?? Infinity) - Date.now()
    )
  }
  check(wake = false) {
    clearTimeout(this.handle)
    const p = this.plan
    if (!p.sleepId) return
    const left = this.dueIn()
    if (wake && (p.waitingKey || left <= 0)) {
      this.complete('wake')
      this.notify(true)
    } else if (left > 0) {
      if (!Number.isFinite(left)) return
      this.handle = setTimeout(
        () => {
          if (this.plan === p) this.check()
        },
        Math.min(left, 15000)
      )
      if (p.timer && this.elapsedEnd != null) {
        const projected = Date.now() + Math.round(this.elapsedEnd - this.elapsed())
        if (Math.abs(projected - p.timer) > 500) {
          p.timer = projected
          this.notify(false)
        }
      }
    } else if (p.latest && p.latest <= Date.now()) {
      this.complete('limit')
      this.notify(true)
    } else if (p.finishTrack && this.isPlaying() && !this.suspended) {
      const { key, reliable } = this.target()
      if (reliable && key) {
        this.plan = { ...p, timer: undefined, remainingTracks: 1, waitingKey: key }
        this.elapsedEnd = undefined
        this.check()
        this.notify(false)
      } else {
        this.complete('unavailable')
        this.notify(true)
      }
    } else {
      this.complete('time')
      this.notify(true)
    }
  }
  boundary() {
    if (this.dueIn() <= 0) return this.complete('time')
    if (this.plan.waitingKey && this.plan.waitingKey !== this.target().key) return false
    const left = this.plan.remainingTracks
    if (!left) return false
    if (left === 1) return this.complete('track')
    this.plan = { ...this.plan, remainingTracks: left - 1 }
    return false
  }
}
