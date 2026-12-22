import { sameRecording } from '../../core/match'
import { chooseRendition } from '../../core/playbackChoice'
import { playbackRestricted } from '../../shared/access'
import type { Local, State } from '../../shared/model'
import type { AudioLevel } from '../../shared/quality'
import { sourceManifest } from '../../shared/sources'
import { alternativeBatches } from '../../services/online'

export type NextRendition = { track: Local; request?: AudioLevel }
type Probe = (track: Local, signal: AbortSignal, level: AudioLevel) => Promise<string>

// A fallback belongs to one occurrence on the spare deck. Keep the queue
// entry intact and pin the chosen recording for subsequent range requests.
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
      // Never splice a different file into the middle of an existing decoder.
      if (this.pinned || (range && !range.startsWith('bytes=0-')) || t.video || t.path ||
          t.format === 'M3U8' || playbackRestricted(t) || sourceManifest(t.source)?.group !== 'song' ||
          !t.album || !t.artist || !t.duration) throw e
      error = e
    }
    const search = AbortSignal.any([signal, this.lookup.signal, AbortSignal.timeout(11000)])
    search.throwIfAborted()
    // Use the exact-recording search of automatic upgrades. A lower tier is
    // acceptable here, but another performance of the same song is not.
    for await (const group of alternativeBatches(t, search, 'upgrade')) {
      const copies = group.filter(item => !item.video && item.format !== 'M3U8' && sameRecording(t, item))
      const choice = await chooseRendition(copies, level, search, this.probe, false)
      search.throwIfAborted()
      if (!choice) continue
      // Never tie the delivered body to the search controller. Promotion
      // retires this lookup while the decoder may still be reading it.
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
