import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { parseLyric } from '../../core/lyrics'
import { isSingleRepeat } from '../../core/queue'
import { mixFallbackOffset, quietOutro } from '../../core/repeatFade'
import {
  selectedMixDevice,
  windowStamp,
  type NeuralWindow,
  mixTrace,
  addLyrics,
  planAutoMix,
  sameAlbum,
  type MixKind,
  type MixView
} from '../../core/autoMix'
import { mixSnapshot } from '../../core/foliaAnalysis'
import type { MixFeatures } from '../../core/mixAnalysis'
import type { Local, Prefs, State } from '../../shared/model'
import { isXmLive } from '../../shared/ximalaya'
import { runMixTask } from './mixTask'
import { mixDevices } from './mixDevices'
import { listener } from '../../services/integrations/sourceAccount'
import { files, verified } from '../../services/mixCatalog'
import { decodeChorus } from './chorusAnalysis'
import { fullLength, mixInputLimit, type AudioCache, type Writer } from './mediaBuffer'

type Input = { path: string; size?: number } | { bytes: Buffer }
type Pair = { a: MixFeatures; b: MixFeatures }
type Observation = { session: string; repeat: boolean; pending: boolean; resolve: (value: Input | undefined) => void }
export class AutoMix {
  private job?: AbortController
  private token = ''
  private pair?: Pair
  private nextLines?: State['lines']
  private lines?: State['lines']
  private sections?: State['songSections']
  private previous?: MixKind
  private device?: number
  // A promoted remote deck will not fetch its beginning again. Retain only
  // features for the exact media session, never the compressed response.
  private streamed = new Map<Local, { session: number; key: string; models: string; scan: MixFeatures }>()
  private boundaries: Partial<Record<keyof Pair, { start: number; pcm: Int16Array }>> = {}
  private requests = new Set<string>()
  // Only the main renderer can request the currently planned pair. Never
  // accept filenames, arbitrary time ranges or media IDs from IPC.
  async neuralWindow(
    s: State,
    session: number,
    key: string,
    stamp: string
  ): Promise<NeuralWindow | undefined> {
    const view = s.autoMix,
      plan = view?.plan,
      job = this.job
    if (
      !job ||
      !view?.neural ||
      !plan ||
      !plan.stems ||
      s.session !== session ||
      s.nextKey !== key ||
      !s.prefs.mixNeural ||
      !s.prefs.mixStems ||
      s.prefs.mixSuspend ||
      s.time >= plan.exit ||
      windowStamp(plan) !== stamp ||
      this.requests.has(stamp) ||
      this.requests.size >= 5
    )
      return
    const { a, b } = this.boundaries
    if (!a || !b) return
    const cut = (boundary: typeof a, start: number, seconds: number) => {
      const i = Math.round((start - boundary.start) * 44100),
        n = Math.ceil(seconds * 44100)
      if (i < 0 || i + n > boundary.pcm.length / 2 + 1024) return
      return boundary.pcm.slice(i * 2, (i + n) * 2)
    }
    const x = cut(a, plan.exit, plan.seconds),
      y = cut(b, plan.entry, plan.seconds * plan.rate)
    if (!x?.length || !y?.length) return
    this.requests.add(stamp)
    const weights = await verified(this.modelDir(), 4).catch(() => undefined)
    if (
      !weights ||
      this.job !== job ||
      job.signal.aborted ||
      s.autoMix !== view ||
      s.nextKey !== key ||
      s.session !== session ||
      !s.prefs.mixNeural ||
      !s.prefs.mixStems ||
      s.prefs.mixSuspend ||
      !s.autoMix?.plan ||
      windowStamp(s.autoMix.plan) !== stamp ||
      s.time >= plan.exit
    )
      return
    return { pcm: [x, y], weights: new Uint8Array(weights.buffer, weights.byteOffset, weights.length) }
  }
  // Evict completed scans only. The live transition keeps its own features.
  scanRecords(clear=false) {
    const count=this.scans.size
    if(clear)this.scans.clear()
    return count
  }
  private scans = new Map<string, MixFeatures>()
  private listeners = new Map<Local, Observation>()
  private nextRecording?: Local
  private fadeInput?: { track: Local; key: string }
  get preparingFade() {
    return !!this.fadeInput
  }
  constructor(
    private root: string,
    private cache: string,
    private modelDir: () => string,
    private audioCache: AudioCache,
    private publish: () => void,
    private previewLyrics?: (track: Local, signal: AbortSignal) => Promise<string | undefined>
  ) {}
  invalidate() {
    this.stop()
    this.streamed.clear()
    this.scans.clear()
  }
  stop() {
    this.job?.abort()
    this.job = undefined
    this.pair = undefined
    this.boundaries = {}
    this.requests.clear()
    this.nextLines = undefined
    this.lines = undefined
    this.sections = undefined
    this.token = ''
    this.listeners.clear()
    this.nextRecording = undefined
    this.fadeInput = undefined
  }

  // Observe the same response being played, without another request or a disk
  // cache. Reject fragments, live streams and permission-limited deliveries.
  observe(t: Local, r: Response, session: string | null, s: State, delivered = t): Writer | undefined {
    const observer = this.listeners.get(t)
    const size = fullLength(r),
      range = r.headers.get('content-range')
    if (
      !observer ||
      (session !== observer.session && !(observer.repeat && session === 'next-' + observer.session)) ||
      (observer.repeat && delivered !== t) ||
      observer.pending ||
      t.noDownload ||
      t.restricted ||
      delivered.restricted ||
      delivered.noDownload ||
      !size ||
      size > mixInputLimit(observer.repeat) ||
      (session !== String(s.session) && session !== 'next-' + s.session) ||
      !r.ok ||
      (r.status !== 200 && r.status !== 206) ||
      ((range || r.status === 206) && range !== 'bytes 0-' + (size - 1) + '/' + size)
    )
      return
    observer.pending = true
    // A paused decoder can stop pulling long before the end of a song.
    // Use the same bounded storage for readAhead and analysis. Cancelling
    // analysis must never invalidate the bytes still feeding playback.
    const memory = Buffer.alloc(size)
    let offset = 0
    return {
      memory,
      write: async (chunk) => {
        if (offset + chunk.length <= size) memory.set(chunk, offset)
        offset += chunk.length
      },
      finish: async (ok) => {
        if (observer !== this.listeners.get(t)) return
        observer.pending = false
        if (ok && offset === size) {
          if (session === 'next-' + s.session) this.nextRecording = delivered
          observer.resolve({ bytes: memory })
        }
      }
    }
  }

  private async input(t: Local, key: string, session: string, signal: AbortSignal, repeat: boolean): Promise<Input | undefined> {
    if (t.path) return { path: t.path }
    if (!t.source || t.restricted || t.noDownload || t.format === 'M3U8') return
    let entry: Observation
    const cancel = () => entry.resolve(undefined)
    const observer = new Promise<Input | undefined>((resolve) => {
      entry = { session, repeat, resolve, pending: false }
      this.listeners.set(t, entry)
      signal.addEventListener('abort', cancel, { once: true })
    })
    const cacheRead = key ? new AbortController() : undefined
    try {
      if (!cacheRead) return await observer
      const readSignal = AbortSignal.any([signal, cacheRead.signal])
      return await Promise.race([this.audioCache.mixInput(key, readSignal, repeat), observer])
    } finally {
      // The response can finish even if the replacement cannot be cached.
      // Release only this pending lookup, leaving the active decoder alone.
      cacheRead?.abort()
      signal.removeEventListener('abort', cancel)
      if (this.listeners.get(t) === entry!) this.listeners.delete(t)
    }
  }
  private async analyze(
    t: Local,
    key: string,
    session: string,
    duration: number,
    p: Prefs,
    signal: AbortSignal,
    side: keyof Pair,
    neural: boolean,
    repeat: boolean,
    progress: (value: MixFeatures) => void
  ) {
    const input = await this.input(t, key, session, signal, repeat)
    if (!input || signal.aborted) return
    const device = this.device
    const dir = this.modelDir()
    const models = [p.mixBeatModel, p.mixKeyModel, p.mixVocalModel].map((on) => on && !p.mixSuspend)
    let identity = ''
    let cached: MixFeatures | undefined
    if ('path' in input) {
      const info = await lstat(input.path)
      if (!info.isFile()) return
      identity = JSON.stringify([
        dir,
        input.path,
        info.size,
        info.mtimeMs,
        Math.round(duration),
        ...models,
        neural,
        device,
        p.mixVocalModel ? (repeat ? 'both' : side) : ''
      ])
      cached = this.scans.get(identity)
      if (cached && !neural) return cached
    }
    const bounded = AbortSignal.any([signal, AbortSignal.timeout(models.some(Boolean) ? 180000 : 40000)])
    const measured =
      duration === 0 ? await decodeChorus(this.root, this.cache, input, 0, bounded, 22050, 1, repeat) : undefined
    if (duration === 0) {
      if (!measured) return
      duration = measured.length / 22050
    }
    const stereo =
      duration <= 480 &&
      (neural || (models[2] && !!(await lstat(join(dir, files[2][0])).catch(() => undefined))?.isFile()))
    const rate = stereo ? 44100 : 22050,
      channels = stereo ? 2 : 1
    const pcm =
      (!stereo && measured) ||
      (await decodeChorus(this.root, this.cache, input, duration, bounded, rate, channels, repeat))
    if (!pcm || signal.aborted) return
    if (neural && stereo) {
      // No complete recording in the renderer or persistent cache.
      const start = side === 'a' ? Math.max(0, pcm.length / 2 - 44100 * 30) : 0
      this.boundaries[side] = { start: start / 44100, pcm: pcm.slice(2 * start, 2 * (start + 44100 * 30)) }
      if (repeat) this.boundaries.b = start ? { start: 0, pcm: pcm.slice(0, 2 * 44100 * 30) } : this.boundaries.a
    }
    // Reuse validated features across output switches and promoted decks.
    // Only the active pair holds PCM, never the 40-entry analysis cache.
    if (cached) return cached
    const features = await runMixTask(
      { pcm, rate, channels, models, side: repeat ? undefined : side, dir, device, threads: p.mixThreads },
      bounded,
      progress
    )
    if (identity && !signal.aborted && features.models.length === models.filter(Boolean).length) {
      if (this.scans.size >= 40) this.scans.delete(this.scans.keys().next().value!)
      this.scans.set(identity, features)
    }
    return features
  }
  // A fixed repeat fade needs only the ending level, not beat tracking or
  // inference. Reuse the measurement only across a confirmed promotion.
  private prepareFade(s: State, track: Local, key: string, duration: number) {
    const { session, current, handoff } = s
    const token = JSON.stringify(['fade', session, current, track.id, key, handoff])
    if (this.token === token && this.fadeInput?.track === track) return
    const prior = s.repeatFade
    const reuse = prior && prior.session === s.transitionFrom && prior.key === current && !handoff &&
      this.fadeInput?.track === track && this.fadeInput.key === key && Math.abs(prior.duration - duration) <= 1
    this.stop()
    s.autoMix = undefined
    this.token = token
    this.fadeInput = { track, key }
    const job = (this.job = new AbortController())
    if (reuse) {
      s.repeatFade = { ...prior, session }
      return
    }
    s.repeatFade = undefined
    const signal = AbortSignal.any([job.signal, AbortSignal.timeout(920000)])
    void this.input(track, key, String(session), signal, true).then(async input => {
      if (!input || signal.aborted || this.job !== job) return
      const rate = 12000
      const pcm = await decodeChorus(this.root, this.cache, input, s.duration || duration,
        AbortSignal.any([signal, AbortSignal.timeout(40000)]), rate, 2, true)
      if (!pcm || signal.aborted || this.job !== job || s.session !== session || s.handoff !== handoff ||
        s.prefs.transition !== 'crossfade' || !isSingleRepeat(s) || s.current !== current) return
      const measured = pcm.length / (rate * 2)
      // Metadata may still be pending. Both clocks validate the measured
      // duration again before applying the offset.
      if (s.duration && Math.abs(measured - s.duration) > 1) return
      s.repeatFade = { session, key: current, duration: measured, offset: quietOutro(pcm, rate) }
      this.publish()
    }).catch(() => {
      // Missing or cancelled analysis leaves the ordinary fixed fade intact.
    })
  }
  sync(s: State, a: Local | undefined, b: Local | undefined, currentPrefs: Prefs) {
    if (s.prefs.transition !== 'automix' || s.stopping) this.streamed.clear()
    // Inventory is refreshed when returning to AutoMix, never on the audio clock.
    if (s.prefs.transition === 'automix' && !s.mixDevices) s.mixDevices = mixDevices()
    if (s.prefs.transition !== 'automix') s.mixDevices = undefined
    this.device = s.prefs.mixGpu
      ? selectedMixDevice(s.mixDevices ?? [], s.prefs.mixAdapter)?.index
      : undefined
    const p = s.prefs,
      key = s.nextKey,
      session = s.session
    const sameRepeat = isSingleRepeat(s) && a?.id === b?.id
    const fade = sameRepeat && p.transition === 'crossfade'
    if (!fade) s.repeatFade = undefined
    if (
      (p.transition !== 'automix' && !fade) ||
      !a ||
      !b ||
      !key ||
      // Pausing may keep the in-flight online pair, never start a new one.
      (!s.playing && (!this.job || (!a.source && !b.source))) ||
      s.stopping ||
      s.deferred ||
      s.error
    ) {
      if (this.job) this.stop()
      s.autoMix = undefined
      s.repeatFade = undefined
      return
    }
    const duration = s.duration || a.duration
    if (
      a.video ||
      b.video ||
      a.missing ||
      b.missing ||
      (!a.path && (a.noDownload || a.restricted)) ||
      (!b.path && (b.noDownload || b.restricted)) ||
      (a.id === b.id && !sameRepeat) ||
      s.mePlayback ||
      s.lxPlayback?.used ||
      p.speed !== 1 ||
      (p.effectsOn && p.tape) ||
      s.tools?.b != null ||
      s.tools?.stopAt != null ||
      s.tools?.notes.speed ||
      isXmLive(a) ||
      isXmLive(b) ||
      a.format === 'M3U8' ||
      b.format === 'M3U8' ||
      !((duration === 0 && a.source && !a.path) || (duration >= 12 && duration <= 900)) ||
      !(b.duration === 0 || (b.duration >= 12 && b.duration <= 900))
    ) {
      if (this.job) this.stop()
      s.repeatFade = undefined
      s.autoMix = fade ? undefined : { session, key, status: 'unsupported' }
      return
    }
    // Authenticated playback bypasses the guest replay cache in media.ts.
    const ak = listener(a.source) ? '' : this.audioCache.key(a, currentPrefs, true),
      bk = sameRepeat ? ak : listener(b.source) ? '' : this.audioCache.key(b, p, true)
    if (fade) return this.prepareFade(s, a, ak, duration)
    const token = JSON.stringify([
      session,
      key,
      a.id,
      b.id,
      s.handoff,
      ak,
      bk,
      b.source && p.autoSwitch,
      // A remote duration can arrive with the first audio frames. Restarting
      // here would lose the only response that contains the beginning.
      a.path ? Math.round(duration) : undefined,
      p.crossfadeSeconds,
      p.mixStems && p.mixNeural && s.mixFiles?.[4],
      p.onlineLyrics,
      this.device,
      ...Object.entries(p)
        .filter(([k]) => k.startsWith('mix') && k !== 'mixCard' && k !== 'mixRing' && k !== 'mixMirror')
        .map(([, v]) => v)
    ])
    if (
      s.autoMix?.session === session &&
      s.autoMix.key === key &&
      s.autoMix.plan &&
      s.time >= s.autoMix.plan.exit - 0.5 &&
      this.job
    )
      return
    if (token === this.token) {
      if (this.pair && !a.path && duration && Math.abs(this.pair.a.duration - duration) > 2) {
        this.stop()
        s.autoMix = { session, key, status: 'unavailable' }
      } else if (this.pair && (this.lines !== s.lines || this.sections !== s.songSections)) {
        this.decide(s, a, b)
      }
      return
    }
    if (s.autoMix?.plan && s.transitionFrom === s.autoMix.session) this.previous = s.autoMix.plan.kind
    const previousEdges =
      sameRepeat && this.pair && this.pair.a === this.pair.b && s.autoMix?.session === s.transitionFrom
        ? this.boundaries
        : undefined
    this.stop()
    if (!s.playing) {
      s.autoMix = undefined
      return
    }
    this.token = token
    const job = (this.job = new AbortController())
    const view: MixView = (s.autoMix = { session, key, status: 'analyzing' })
    const signal = AbortSignal.any([
      job.signal,
      AbortSignal.timeout(
        Math.min(
          920000,
          // A backward seek extends the real playback window. Keep a pending
          // CPU vocal pass alive on short tracks. Replacing either deck still
          // aborts the job immediately, and results cannot move a frozen plan.
          Math.max(
            p.mixVocalModel && !p.mixSuspend ? 90000 : 15000,
            Math.ceil(((duration || 900) - (Number.isFinite(s.time) ? s.time : 0)) * 1000)
          )
        )
      )
    ])
    // Publish DSP immediately. Optional inference may outlast a short song.
    // Freeze the chosen plan before preroll so a late model can never move the handoff.
    const modelKey = JSON.stringify([
      this.modelDir(),
      this.device,
      p.mixSuspend,
      p.mixBeatModel,
      p.mixKeyModel,
      p.mixVocalModel
    ])
    const neural = !!(
      p.mixStems &&
      p.mixNeural &&
      !p.mixSuspend &&
      s.mixFiles?.[4] === files[4][1] &&
      !a.restricted &&
      !b.restricted &&
      !a.noDownload &&
      !b.noDownload
    )
    const available: Partial<Pair> = {}
    const accept = (side: keyof Pair, value?: MixFeatures) => {
      if (this.job !== job || s.autoMix !== view || !value || signal.aborted || view.status === 'preloadFailed') return
      if (view.plan && s.time >= view.plan.exit - 0.5) return
      if (side === 'a' && !a.path && s.duration && Math.abs(value.duration - s.duration) > 2) return
      const t = side === 'a' ? a : this.nextRecording ?? b
      if (!t.path && t.source && (!s.handoff || sameRepeat)) {
        if (this.streamed.size >= 4) this.streamed.delete(this.streamed.keys().next().value!)
        this.streamed.set(t, {
          session,
          key: side === 'a' ? s.current : key,
          models: modelKey,
          scan: value
        })
      }
      available[side] = value
      // Publish the first validated DSP pass for both decks immediately.
      // Optional model results may arrive after the transition has begun.
      if (sameRepeat) {
        available.b = value
        view.fallbackFade = { duration: value.duration, offset: mixFallbackOffset(value) }
      }
      if (!available.a || !available.b) return
      this.pair = { a: available.a, b: available.b }
      this.decide(s, a, b)
      this.publish()
    }
    const run = async (side: keyof Pair, t: Local, cacheKey: string, length: number) => {
      // A staged quality switch may keep the same track object and session.
      // Only a fresh observation may seed the following repeat in that case.
      if (sameRepeat && s.handoff) this.streamed.delete(t)
      const prior = this.streamed.get(t)
      if (
        prior &&
        !s.handoff &&
        prior.models === modelKey &&
        // Matched online releases may round their durations to whole seconds.
        (!length || Math.abs(prior.scan.duration - length) < 0.5 ||
          (side === 'a' && s.actualRecording && Math.abs(prior.scan.duration - length) <= 1)) &&
        (prior.session === session || (side === 'a' && prior.session === s.transitionFrom)) &&
        prior.key === (side === 'a' ? s.current : key)
      ) {
        if (neural && previousEdges?.a && previousEdges.b) this.boundaries = previousEdges
        accept(side, prior.scan)
        return
      }
      const request = side === 'a' ? String(session) : 'next-' + session
      const result = await this.analyze(t, cacheKey, request, length, p, signal, side, neural, sameRepeat, (x) =>
        accept(side, x)
      )
      if (!available[side] || (sameRepeat && available[side] !== result)) accept(side, result)
    }
    // Prefetch only lyrics for the queued song. Never search for a different
    // recording or let a late reply modify a new playback session.
    if (!sameRepeat && p.mixVocals && !b.lyric && b.source && !b.restricted && p.onlineLyrics && this.previewLyrics) {
      void this.previewLyrics(b, AbortSignal.any([signal, AbortSignal.timeout(8000)]))
        .then((text) => {
          if (!text || text.length > 250000 || this.job !== job || signal.aborted || s.autoMix !== view)
            return
          this.nextLines = parseLyric(text)
          if (!this.pair || (view.plan && s.time >= view.plan.exit - 0.5)) return
          this.decide(s, a, b)
          this.publish()
        })
        .catch(() => {})
    }
    const jobs = [run('a', a, ak, duration)]
    if (!sameRepeat) jobs.push(run('b', b, bk, b.duration))
    void Promise.allSettled(jobs).then(() => {
      if (this.job !== job || s.autoMix !== view || this.pair || view.status === 'preloadFailed') return
      view.status = 'unavailable'
      this.publish()
    })
  }
  private decide(s: State, a: Local, b: Local) {
    const { a: x, b: y } = this.pair!
    const view = s.autoMix!
    if (view.status === 'preloadFailed') return
    this.lines = s.lines
    this.sections = s.songSections
    const lines = a.id === b.id ? s.lines : this.nextLines ?? (b.lyric && b.lyric.length < 250000 ? parseLyric(b.lyric) : [])
    const trace = mixTrace()
    const plan = planAutoMix(
      addLyrics(x, s.lines, a.title),
      addLyrics(y, lines, b.title),
      s.prefs,
      sameAlbum(a, b),
      s.songSections,
      this.previous,
      trace
    )
    view.neural = !!(plan?.stems && plan.seconds <= 25 && this.boundaries.a && this.boundaries.b)
    view.trace = trace
    view.bpm = [x.outro.bpm, y.intro.bpm]
    view.providers = [x.beatProvider || '', y.beatProvider || '']
    view.models = x.models.filter((m) => y.models.includes(m))
    view.analysis = mixSnapshot(x)
    view.status = !plan ? 'unavailable' : s.time > plan.exit + 0.12 ? 'late' : 'ready'
    view.plan = view.status === 'ready' ? plan : undefined
  }
}
