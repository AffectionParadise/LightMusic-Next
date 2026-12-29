import { sameRecording } from '../../core/match'
import { chooseRendition } from '../../core/playbackChoice'
import { playbackRestricted } from '../../shared/access'
import type { Local, State } from '../../shared/model'
import type { AudioLevel } from '../../shared/quality'
import { sourceManifest } from '../../shared/sources'
import { alternativeBatches } from '../../services/online'

export type NextRendition = { track: Local; request?: AudioLevel }
type Probe = (track: Local, signal: AbortSignal, level: AudioLevel) => Promise<string | undefined>

// 回退仅作用于备用轨的一个条目，保留队列项并固定所选录音供后续范围请求。
export class NextSource {
  private lookup = new AbortController()
  private pinned?: NextRendition

  get selected() {
    return this.pinned?.track !== this.original ? this.pinned : undefined
  }

  constructor(
    readonly session: number,
    readonly key: string,
    readonly original: Local,
    private probe: Probe
  ) {}

  matches(s: State, track?: Local) {
    return !this.lookup.signal.aborted && s.session === this.session && s.nextKey === this.key &&
      s.next === this.original.id && track === this.original && !s.deferred && !s.stopping && !s.error &&
      s.prefs.autoSwitch && (s.prefs.transition !== 'normal' || s.prefs.preload)
  }

  cancel() {
    this.lookup.abort()
  }

  async open(
    range: string | null,
    signal: AbortSignal,
    level: AudioLevel,
    read: (item: NextRendition) => Promise<Response>
  ) {
    const t = this.original
    const initial = this.pinned ?? { track: t }
    let error: unknown
    try {
      const response = await read(initial)
      this.pinned ??= initial
      return response
    } catch (e) {
      // 禁止在现有解码器中途拼入其他文件。
      if (this.pinned || (range && !range.startsWith('bytes=0-')) || t.video || t.path ||
          t.format === 'M3U8' || playbackRestricted(t) || sourceManifest(t.source)?.group !== 'song' ||
          !t.album || !t.artist || !t.duration) throw e
      error = e
    }
    const search = AbortSignal.any([signal, this.lookup.signal, AbortSignal.timeout(11000)])
    search.throwIfAborted()
    // 沿用自动升级的精确录音搜索，允许较低档位，不接受同一歌曲的其他演唱版本。
    for await (const group of alternativeBatches(t, search, 'upgrade')) {
      const copies = group.filter(item => !item.video && item.format !== 'M3U8' && sameRecording(t, item))
      const choice = await chooseRendition(copies, level, search, this.probe, false)
      search.throwIfAborted()
      if (!choice) continue
      // 响应正文不能绑定搜索控制器。备用轨接管时查询已结束，解码器可能仍在读取。
      const response = await read(choice)
      if (signal.aborted || this.lookup.signal.aborted || this.pinned) {
        void response.body?.cancel().catch(() => {})
        throw error
      }
      this.pinned = choice
      return response
    }
    throw error
  }
}
