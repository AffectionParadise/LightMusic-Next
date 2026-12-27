// One meter per metadata run. Use the monotonic clock even across retries.
export class MatchRate {
  private recent: number[] = []
  private count = 0
  constructor(private readonly start: number) {}

  finish(now: number) {
    this.count++
    this.recent.push(now)
    return this.read(now)
  }

  read(now: number) {
    const span = Math.min(now - this.start, 60_000)
    const first = this.recent.findIndex(time => time > now - 60_000)
    if (first < 0) this.recent.length = 0
    else if (first) this.recent.splice(0, first)
    if (span < 10_000 || this.count < 3) return
    return Math.round(this.recent.length * 600_000 / span) / 10
  }
}
