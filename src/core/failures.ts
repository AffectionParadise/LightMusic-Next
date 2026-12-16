import { type Entry, Order } from './queue'
// Only successful playback or a new user selection ends the current failed run.
export class Failures {
  private failed = new Set<string>()
  reset() {
    this.failed.clear()
  }
  next(q: Entry[], key: string, mode: number, order: Order, limit = 20) {
    if (!key || !q.length || mode === 100 || mode === 101) return
    if (this.failed.size >= limit || this.failed.has(key)) return
    this.failed.add(key)
    if (q.every((e) => this.failed.has(e.key))) return
    let from = key
    for (let i = 0; i < 2 * q.length; i++) {
      const next = order.peek(q, from, mode, 1, true)
      if (!next) return
      if (mode === 104) order.accept(next, 1, q.length)
      if (!this.failed.has(next)) return next
      from = next
    }
  }
}
