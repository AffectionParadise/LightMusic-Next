import { belowPreference, improvesPlayback } from '../../core/playbackChoice'
import { sameRecording } from '../../core/match'
import { confirmRendition } from './confirmRendition'
import { qualityLabel } from '../../services/media/mediaInspection'
import { playbackRestricted } from '../../shared/access'
import { defaults, type Local, type State } from '../../shared/model'
import { preferredAudio, type AudioLevel } from '../../shared/quality'
import { sourceManifest } from '../../shared/sources'
import { alternativeBatches } from '../../services/online'

type Read = (item: NextRendition, signal: AbortSignal) => Promise<Response>
export type NextRendition = { track: Local; request?: AudioLevel; upgradeFrom?: string }
type Probe = (track: Local, signal: AbortSignal, level: AudioLevel) => Promise<string | undefined>

// 回退仅作用于备用轨的一个条目，保留队列项并固定所选录音供后续范围请求。
export class NextSource {
  private lookup = new AbortController()
  private pinned?: NextRendition

  get selected() {
    return this.pinned?.track !== this.original ? this.pinned : undefined
  }

  private deciding?: Promise<void>
  private readonly onFailure: boolean
  private readonly onLow: boolean
  private readonly level: AudioLevel
  private readonly budget: number

  constructor(
    readonly session: number,
    readonly key: string,
    readonly original: Local,
    private probe: Probe,
    prefs = defaults
  ) {
    this.onFailure = prefs.autoSwitch
    this.onLow = prefs.autoUpgrade
    this.level = preferredAudio(prefs)
    this.budget = Math.min(11000, prefs.mediaTimeout * 1000 - 500)
  }

  matches(s: State, track?: Local) {
    return !this.lookup.signal.aborted && s.session === this.session && s.nextKey === this.key &&
      s.next === this.original.id && track === this.original && !s.deferred && !s.stopping && !s.error &&
      s.prefs.autoSwitch === this.onFailure && s.prefs.autoUpgrade === this.onLow &&
      preferredAudio(s.prefs) === this.level && (s.prefs.transition !== 'normal' || s.prefs.preload)
  }

  cancel() {
    this.lookup.abort()
  }

  async open(
    range: string | null,
    signal: AbortSignal,
    level: AudioLevel,
    read: Read,
    cachedLabel?: string
  ): Promise<Response> {
    // Chromium 会在首段尚未确定时追加范围请求。只让第一个请求选择录音，不共享响应正文。
    while (this.deciding) await this.deciding
    signal.throwIfAborted()
    this.lookup.signal.throwIfAborted()
    if (this.pinned) return read(this.pinned, signal)
    const pending = this.choose(range, signal, level, read, cachedLabel)
    this.deciding = pending.then(() => {}, () => {})
    try {
      return await pending
    } finally {
      this.deciding = undefined
    }
  }

  private async choose(
    range: string | null, signal: AbortSignal, level: AudioLevel, read: Read, cachedLabel?: string
  ) {
    const t = this.original
    const initial = { track: t }
    const start = Date.now()
    const eligible = (!range || range.startsWith('bytes=0-')) && !t.video && !t.path &&
      t.format !== 'M3U8' && !playbackRestricted(t) && sourceManifest(t.source)?.group === 'song' &&
      !t.programId && t.album && t.artist && t.duration > 0
    let original: Response | undefined
    let error: unknown
    try {
      original = await read(initial, signal)
    } catch (e) {
      if (!eligible || !this.onFailure) throw e
      error = e
    }
    const label = original && eligible && this.onLow ? cachedLabel ?? qualityLabel(t, original) : undefined
    const remaining = this.budget - (Date.now() - start)
    if (remaining > 0 && (!original || belowPreference(label, level))) {
      const search = AbortSignal.any([signal, this.lookup.signal, AbortSignal.timeout(remaining)])
      try {
        const better = await this.alternative(search, level, read, label)
        if (better) {
          void original?.body?.cancel().catch(() => {})
          return better
        }
      } catch (e) {
        error ??= e
      }
    }
    if (signal.aborted || this.lookup.signal.aborted) {
      void original?.body?.cancel().catch(() => {})
      throw error ?? signal.reason ?? this.lookup.signal.reason
    }
    if (!original) throw error
    this.pinned = initial
    return original
  }

  private async alternative(search: AbortSignal, level: AudioLevel, read: Read, current?: string) {
    const t = this.original
    // 沿用自动升级的精确录音搜索，允许较低档位，不接受同一歌曲的其他演唱版本。
    for await (const group of alternativeBatches(t, search, 'upgrade')) {
      const copies = group.filter(item => !item.video && item.format !== 'M3U8' && sameRecording(t, item))
      const confirmed = await confirmRendition(copies, level, search, this.probe, current, async choice => {
        // 候选正文只受媒体请求约束，接管后移除搜索期限和队列变更的取消监听。
        const control = new AbortController()
        const abort = () => control.abort()
        search.throwIfAborted()
        search.addEventListener('abort', abort, { once: true })
        try {
          const response = await read(choice, control.signal).catch(() => undefined)
          if (!response) return
          const cancel = () => void response.body?.cancel().catch(() => {})
          const label = qualityLabel(choice.track, response)
          if (search.aborted || (current && !improvesPlayback(current, label, level))) {
            cancel()
            return
          }
          return { response, label, cancel }
        } finally {
          search.removeEventListener('abort', abort)
        }
      })
      if (!confirmed) continue
      if (search.aborted) {
        confirmed.ready.cancel()
        search.throwIfAborted()
      }
      this.pinned = current ? { ...confirmed.choice, upgradeFrom: current } : confirmed.choice
      return confirmed.ready.response
    }
  }
}
