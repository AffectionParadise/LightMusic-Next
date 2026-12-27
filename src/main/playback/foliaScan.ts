import { randomUUID } from 'node:crypto'
import { lstat } from 'node:fs/promises'
import type { Local, State } from '../../shared/model'
import { privateMode } from '../../shared/playHistory'
import { isXmLive } from '../../shared/ximalaya'
import type { AudioCache } from './mediaBuffer'
import { files, verified } from '../../services/mixCatalog'
import { hasNative, nativeFeatures } from './foliaNative'
import { decodeChorus } from './chorusAnalysis'
import { runMixTask } from './mixTask'
import {
  mixSnapshot, stemWindow, validSummary, windowSamples,
  type FoliaFeatures, type FoliaScan, type StemInput, type StemSummary
} from '../../core/foliaAnalysis'

type CacheReader = {
  key: (track: Local) => string
  read: AudioCache['mixInput']
}

export function scanEligibility(s: State, t?: Local, cacheKey = ''): FoliaScan['status'] | undefined {
  if (s.prefs.foliaAnalysis !== true && s.prefs.foliaAnalysis !== 'cached') return
  if (!t || t.video || t.missing || t.restricted || t.noDownload || t.duration < 12 ||
      !Number.isFinite(t.duration) || t.duration > 480 || privateMode(s) || s.privateTrack) return 'unsupported'
  if (s.prefs.foliaAnalysis === 'cached') return !t.source && t.path ? 'checking' : 'unsupported'
  if (t.source ? (!cacheKey || t.path || s.mePlayback || s.lxPlayback?.used ||
      t.format?.toUpperCase() === 'M3U8' || isXmLive(t)) : !t.path) return 'unsupported'
  if (s.prefs.mixSuspend || s.prefs.transition === 'automix') return 'waiting'
  const has = (i: number) => s.mixFiles?.[i] === files[i][1]
  if (!(has(0) && has(3)) && !has(2) && !has(4) && !(has(3) && has(5) && hasNative())) return 'missing'
  return 'analyzing'
}

// Only the active session receives features. Neither paths nor cache keys cross IPC.
export class FoliaScanController {
  private key = ''
  private controller?: AbortController
  private next?: (id: string, index: number, result?: StemSummary | null) => Promise<StemInput | undefined>
  // Bounded in-memory summaries for local files only. No audio, weights or remote results.
  private recent = new Map<string, { stamp: string; models: string; data: FoliaFeatures; device?: FoliaScan['device'] }>()
  constructor(private root: string, private cache: string, private dir: () => string, private notify: () => void,
    private reader?: CacheReader) {}

  stop() {
    this.controller?.abort()
    this.controller = this.next = undefined
    this.key = ''
  }
  window(job: string, index: number, result?: StemSummary | null) {
    return this.next?.(job, index, result)
  }
  sync(s: State, t?: Local) {
    if (!s.prefs.foliaAnalysis || privateMode(s) || s.privateTrack) this.recent.clear()
    const cacheKey = t?.source && s.prefs.foliaAnalysis === true ? this.reader?.key(t) ?? '' : ''
    const status = scanEligibility(s, t, cacheKey)
    const identity = JSON.stringify([t?.id, t?.path, t?.duration])
    const models = status === 'analyzing' ? JSON.stringify([this.dir(), s.mixFiles]) : ''
    const key = status ? JSON.stringify([s.session, identity, cacheKey, status, models]) : ''
    if (!status) delete s.foliaScan
    if (this.key === key) return
    this.stop()
    this.key = key
    if (!status) return
    const scan: FoliaScan = { session: s.session, status }
    s.foliaScan = scan
    if (!t || (status !== 'analyzing' && status !== 'checking')) return
    const readOnly = status === 'checking'
    const stored = cacheKey ? undefined : this.recent.get(identity)
    const cached = readOnly || stored?.models === models ? stored : undefined
    if (readOnly && !cached) {
      scan.status = 'uncached'
      return
    }
    const ctl = this.controller = new AbortController()
    const signal = AbortSignal.any([ctl.signal, AbortSignal.timeout(300000)])
    const live = () => this.controller === ctl && s.foliaScan === scan && s.session === scan.session
    const allowed = () => live() && scanEligibility(s, t, cacheKey) === status &&
      (!cacheKey || this.reader?.key(t) === cacheKey)
    const publish = (data?: FoliaFeatures) => {
      scan.data = data
      scan.status = !data ? 'failed' : data.beatTimes.length && data.drums && data.vocals ? 'ready' : 'partial'
    }
    const run = async () => {
      if (!allowed()) { scan.status = 'unsupported'; return }
      // mixInput only waits for an existing playback buffer to commit. Never
      // start a download or analyse a stream fragment or a stale session.
      const input: Parameters<typeof decodeChorus>[2] | undefined =
        cacheKey ? await this.reader?.read(cacheKey, signal) : { path: t.path! }
      if (!input || !allowed()) { scan.status = 'unsupported'; return }
      const stamp = async () => {
        if (!('path' in input)) return ''
        const info = await lstat(input.path)
        if (!info.isFile() || info.size > 128 * 1024 * 1024 ||
            (input.size !== undefined && (info.size !== input.size || info.nlink !== 1))) throw Error('Invalid input')
        return JSON.stringify([info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs])
      }
      const before = await stamp()
      signal.throwIfAborted()
      if (!allowed()) { scan.status = 'unsupported'; return }
      if (cached && cached.stamp === before) {
        this.recent.delete(identity)
        this.recent.set(identity, cached)
        scan.device = cached.device
        scan.cached = true
        publish(cached.data)
        return
      }
      if (cached) this.recent.delete(identity)
      if (readOnly) { scan.status = 'uncached'; return }
      const dir = this.dir()
      const has = (i: number) => s.mixFiles?.[i] === files[i][1]
      const beat = has(0) && has(3)
      const pcm = await decodeChorus(this.root, this.cache, input, t.duration, signal, 44100, 2)
      if (!pcm?.length || Math.abs(pcm.length / 88200 - t.duration) > 2) throw Error('Incomplete audio')
      signal.throwIfAborted()
      let data: FoliaFeatures | undefined
      const cpu = async (beats: boolean, vocals: boolean) => {
        if (signal.aborted) return
        const result = await runMixTask({
          pcm: pcm.slice(), rate: 44100, channels: 2, models: [beats, false, vocals], dir, side: 'whole', threads: 1
        }, signal, () => {}).catch(error => {
          if (!signal.aborted) throw error
        })
        ctl.signal.throwIfAborted()
        if (!result) return
        return mixSnapshot(result, true)
      }
      if (has(3) && has(5)) data = await nativeFeatures('beat', dir, pcm, signal)
      const useBeat = beat && !data?.beatTimes.length
      if (useBeat || (!has(4) && has(2))) {
        const fallback = await cpu(useBeat, !has(4) && has(2))
        if (!data?.beatTimes.length) data = fallback
        else if (fallback?.vocals) data.vocals = fallback.vocals
      }
      if (has(4)) {
        const stems = signal.aborted ? undefined : await this.stems(pcm, dir, scan, signal)
        // Session cancellation invalidates everything. A deadline can still leave valid beats.
        ctl.signal.throwIfAborted()
        scan.device = stems ? 'webgpu' : 'fallback'
        if (stems) data = { beatTimes: [], ...data, ...stems }
        else {
          const native = await nativeFeatures('stems', dir, pcm, signal)
          ctl.signal.throwIfAborted()
          if (native?.vocals && native.drums) {
            data = { beatTimes: [], ...data, drums: native.drums, vocals: native.vocals }
            scan.device = 'mnn'
          } else if (has(2) && !signal.aborted) {
            const backup = await cpu(false, true)
            if (backup?.vocals) data = { beatTimes: [], ...data, vocals: backup.vocals }
          }
        }
      }
      if (before !== await stamp() || !allowed()) throw Error('Track changed')
      if (!cacheKey && data && !signal.aborted && scan.device !== 'fallback') {
        this.recent.set(identity, { stamp: before, models, data, device: scan.device })
        if (this.recent.size > 4) this.recent.delete(this.recent.keys().next().value!)
      }
      publish(data)
    }
    const timer = setTimeout(() => {
      void run().catch(() => {
        if (readOnly && live()) this.recent.delete(identity)
        scan.status = readOnly ? 'uncached' : 'failed'
      }).finally(() => {
        if (live()) { delete scan.job; this.next = undefined; this.notify() }
      })
    }, cached ? 0 : 2500)
    ctl.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  }

  private async stems(pcm: Int16Array, dir: string, scan: FoliaScan, signal: AbortSignal) {
    const job = randomUUID()
    const drums: NonNullable<FoliaFeatures['drums']> = [], levels: number[] = []
    type Output = Pick<FoliaFeatures, 'drums' | 'vocals'>
    signal.throwIfAborted()
    return new Promise<Output | undefined>(resolve => {
      let index = 0
      let timer: ReturnType<typeof setTimeout>
      const finish = (result?: Output) => {
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        if (scan.job !== job) return
        this.next = undefined
        delete scan.job
        resolve(result)
      }
      const cancel = () => finish()
      signal.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(cancel, 30000)
      this.next = async (id, i, summary) => {
        if (id !== job || index !== i || signal.aborted) return
        const start = index * windowSamples
        index++
        clearTimeout(timer)
        timer = setTimeout(cancel, 30000)
        if (summary === null) { cancel(); return }
        if (i > 0) {
          const count = Math.min(windowSamples, pcm.length / 2 - start + windowSamples)
          if (!validSummary(summary, count)) { cancel(); return }
          levels.push(...summary.voice)
          for (const { time, kind, strength } of summary.drums) drums.push({ time: time + (i - 1) * 3, kind, strength })
          if (start >= pcm.length / 2) { finish({ drums, vocals: { start: 0, levels } }); return }
        }
        const weights = i ? undefined : await verified(dir, 4).catch(() => undefined)
        if (!i && !weights) { cancel(); return }
        if (signal.aborted || scan.job !== job) return
        return { ...stemWindow(pcm, start), weights }
      }
      scan.job = job
      this.notify()
    })
  }
}
