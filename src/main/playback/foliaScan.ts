import { randomUUID } from 'node:crypto'
import { lstat } from 'node:fs/promises'
import type { Local, State } from '../../shared/model'
import { privateMode } from '../../shared/playHistory'
import { files, verified } from '../../services/mixCatalog'
import { hasNative, nativeFeatures } from './foliaNative'
import { decodeChorus } from './chorusAnalysis'
import { runMixTask } from './mixTask'
import {
  mixSnapshot, stemWindow, validSummary, windowSamples,
  type FoliaFeatures, type FoliaScan, type StemInput, type StemSummary
} from '../../core/foliaAnalysis'

export function scanEligibility(s: State, t?: Local): FoliaScan['status'] | undefined {
  if (!s.prefs.foliaAnalysis) return
  if (!t?.path || t.source || t.video || t.restricted || t.noDownload || t.duration < 12 ||
      !Number.isFinite(t.duration) || t.duration > 480 || privateMode(s) || s.privateTrack) return 'unsupported'
  if (s.prefs.mixSuspend || s.prefs.transition === 'automix') return 'waiting'
  const has = (i: number) => s.mixFiles?.[i] === files[i][1]
  if (!(has(0) && has(3)) && !has(2) && !has(4) && !(has(3) && has(5) && hasNative())) return 'missing'
  return 'analyzing'
}

// One local session owns the data. Never give a renderer a path, arbitrary range or reusable weights endpoint.
export class FoliaScanController {
  private key = ''
  private controller?: AbortController
  private next?: (id: string, index: number, result?: StemSummary | null) => Promise<StemInput | undefined>
  constructor(private root: string, private cache: string, private dir: () => string, private notify: () => void) {}

  stop() {
    this.controller?.abort()
    this.controller = this.next = undefined
    this.key = ''
  }
  window(job: string, index: number, result?: StemSummary | null) {
    return this.next?.(job, index, result)
  }
  sync(s: State, t?: Local) {
    const status = scanEligibility(s, t)
    const key = status ? JSON.stringify([s.session, t?.id, t?.path, t?.duration, status, this.dir(), s.mixFiles]) : ''
    if (this.key === key) return
    this.stop()
    this.key = key
    if (!status) { delete s.foliaScan; return }
    const scan: FoliaScan = { session: s.session, status }
    s.foliaScan = scan
    if (status !== 'analyzing' || !t?.path) return
    const ctl = this.controller = new AbortController()
    const signal = AbortSignal.any([ctl.signal, AbortSignal.timeout(300000)])
    const live = () => this.controller === ctl && s.foliaScan === scan && s.session === scan.session
    const run = async () => {
      const dir = this.dir(), path = t.path!, before = await lstat(path)
      if (!before.isFile() || before.size > 128 * 1024 * 1024) throw Error('Invalid input')
      const has = (i: number) => s.mixFiles?.[i] === files[i][1]
      const beat = has(0) && has(3)
      const pcm = await decodeChorus(this.root, this.cache, { path }, t.duration, signal, 44100, 2)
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
      const after = await lstat(path)
      if (!live() || before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ino !== after.ino)
        throw Error('Track changed')
      scan.data = data
      scan.status = !data ? 'failed' : data.beatTimes.length && data.drums && data.vocals ? 'ready' : 'partial'
    }
    const timer = setTimeout(() => {
      void run().catch(() => { scan.status = 'failed' }).finally(() => {
        if (live()) { delete scan.job; this.next = undefined; this.notify() }
      })
    }, 2500)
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
