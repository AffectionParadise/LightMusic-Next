import { privateMode } from '../../shared/playHistory'
import type { State } from '../../shared/model'

// One reporter per login. Count consecutive advancing playback, not seek
// distance or the time a paused tab spends in the background.
export class ServerPlayback {
  private session = -1
  private started = false
  private submitted = false
  private elapsed = 0
  private previous?: { time: number; now: number }
  private id?: string
  private active?: string
  private controller = new AbortController()
  constructor(
    private resolve: (handle: string) => string | undefined,
    private send: (song: string, submission: boolean, signal: AbortSignal) => Promise<void>,
    private failed: () => void
  ) {}
  clear() {
    this.controller.abort()
    this.controller = new AbortController()
    this.session = -1
    this.previous = undefined
  }
  tick(s: State, now = performance.now()) {
    if (s.privateTrack || privateMode(s)) {
      if (this.session !== -1) this.clear()
      return
    }
    if (this.session !== s.session || this.active !== s.current) {
      this.active = s.current
      this.session = s.session
      const handle = s.queue.find(e => e.key === s.current)?.id
      this.id = handle && this.resolve(handle)
      this.started = this.submitted = false
      this.elapsed = 0
      this.previous = undefined
    }
    if (!this.id || this.submitted) return
    const last = this.previous
    this.previous = s.playing && !s.deferred && !s.stopping && !s.error ? { time: s.time, now } : undefined
    if (!last || !this.previous) return
    const dt = (now - last.now) / 1000
    const advance = s.time - last.time
    if (dt <= 0 || dt > 3 || advance <= 0 || advance > dt * Math.max(1, s.prefs.speed) + 0.5) return
    this.elapsed += Math.min(dt, advance)
    if (!this.started) {
      this.started = true
      this.report(this.id, false)
    }
    if (this.elapsed >= (s.duration > 0 ? Math.min(60, s.duration / 2) : 60)) {
      this.submitted = true
      this.report(this.id, true)
    }
  }
  private report(id: string, submission: boolean) {
    const signal = this.controller.signal
    void this.send(id, submission, AbortSignal.any([signal, AbortSignal.timeout(8000)]))
      .catch(() => { if (!signal.aborted) this.failed() })
  }
}
