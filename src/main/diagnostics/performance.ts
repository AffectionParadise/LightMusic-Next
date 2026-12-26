import { monitorEventLoopDelay } from 'node:perf_hooks'

// Diagnostic runs use a disposable profile. Never accept event names or data
// from IPC here. Counters are aggregated in place, not one record per tick.
export class PerformanceCounters {
  private readonly counts: Record<string, number> = Object.create(null)
  private readonly latest: Record<string, number> = Object.create(null)
  private readonly spans: Record<string, { count: number; totalMs: number; maxMs: number; long: number }> =
    Object.create(null)
  private readonly loop = monitorEventLoopDelay({ resolution: 20 })
  constructor() {
    this.loop.enable()
  }
  count(key: string, by = 1) {
    this.counts[key] = (this.counts[key] ?? 0) + by
  }
  gauge(key: string, value: number) {
    this.latest[key] = value
  }
  start(key: string) {
    const start = performance.now()
    return () => {
      const ms = performance.now() - start
      const span = this.spans[key] ??= { count: 0, totalMs: 0, maxMs: 0, long: 0 }
      span.count++
      span.totalMs += ms
      span.maxMs = Math.max(span.maxMs, ms)
      if (ms >= 50) span.long++
    }
  }
  snapshot() {
    return {
      counts: { ...this.counts },
      latest: { ...this.latest },
      spans: structuredClone(this.spans),
      eventLoopP95Ms: this.loop.count ? this.loop.percentile(95) / 1e6 : null
    }
  }
  close() {
    this.loop.disable()
  }
}

export const costs = process.env.LIGHTMUSIC_PERF === '1' && process.env.LIGHTMUSIC_PROFILE
  ? new PerformanceCounters()
  : undefined
if (costs) process.once('exit', () => {
  costs.close()
  console.info('LM_PERF ' + JSON.stringify(costs.snapshot()))
})
