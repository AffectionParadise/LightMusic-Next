import type { FoliaFeatures } from '../core/foliaAnalysis'

type Display = {
  mode: string
  seed?: string | number
  songTitle?: string
  songArtist?: string
  songAlbum?: string
  coverUrl?: string
  paused?: boolean
  duration?: number
}
type EventName = 'playback.stateChanged' | 'playback.songChanged'
type Listener = (event: unknown) => void | Promise<void>
type Handle = { ref?: unknown } | null
type Beats = { key: string; events: { t: number; kind: string }[] }

// Export-context mods have no control of the player. Grant a transient reference
// to the displayed song, with no queue ID, filesystem path or history access.
export function modPlayback(position: () => number) {
  const subscriptions = new Map<string, Map<EventName, Set<Listener>>>()
  let revision = 0
  let shown: Display | undefined
  let reference = ''
  let measurements: ReturnType<typeof snapshot> | undefined
  const song = () => shown && reference ? Object.freeze({
    ref: reference, id: null, source: null, title: shown.songTitle ?? '', artist: shown.songArtist ?? '',
    album: shown.songAlbum ?? null, coverUrl: shown.coverUrl ?? null
  }) : null
  const state = () => !shown ? 'stopped' : shown.paused ? 'paused' : 'playing'
  function emit(mode: string, name: EventName, payload: unknown) {
    const handlers = subscriptions.get(mode)?.get(name)
    if (!handlers) return
    for (const handler of [...handlers]) {
      try {
        void Promise.resolve(handler(Object.freeze(payload))).catch(() => undefined)
      } catch {
        // A mod cannot prevent the other listeners or the stage from updating.
      }
    }
  }
  return {
    update(next?: Display, analysis?: FoliaFeatures, beats?: Beats) {
      const previous = shown
      const priorState = state()
      const changed = previous?.mode !== next?.mode || previous?.seed !== next?.seed
      shown = next
      if (changed) reference = next?.seed != null ? 'visible-' + ++revision : ''
      measurements = next && analysis && beats ? snapshot(analysis, beats) : undefined
      if (previous && previous.mode !== next?.mode) {
        emit(previous.mode, 'playback.songChanged', { song: null })
        emit(previous.mode, 'playback.stateChanged', { state: 'stopped' })
      }
      if (!next) return
      if (changed) emit(next.mode, 'playback.songChanged', { song: song() })
      if (changed || priorState !== state()) emit(next.mode, 'playback.stateChanged', { state: state() })
    },
    service(mode: string) {
      const selected = () => shown?.mode === mode
      const read = (who?: Handle) =>
        selected() && (who === undefined || (reference && who?.ref === reference)) ? measurements : undefined
      return {
        playback: Object.freeze({
          getState: () => Object.freeze({
            song: selected() ? song() : null, coverUrl: selected() ? shown?.coverUrl ?? null : null,
            state: selected() ? state() : 'stopped', position: selected() ? Math.max(0, position()) : 0,
            duration: selected() ? shown?.duration ?? 0 : 0, liked: false, canLike: false
          })
        }),
        analysis: Object.freeze({
          getBeats: async (who?: Handle) => read(who)?.beats ?? null,
          getDrums: async (who?: Handle) => read(who)?.drums ?? null,
          getVocalEnvelope: async (who?: Handle) => read(who)?.vocals ?? null
        }),
        events: Object.freeze({
          on(name: EventName, handler: Listener) {
            if (name !== 'playback.stateChanged' && name !== 'playback.songChanged') return () => {}
            const events = subscriptions.get(mode) ?? new Map<EventName, Set<Listener>>()
            const set = events.get(name) ?? new Set<Listener>()
            set.add(handler)
            events.set(name, set)
            subscriptions.set(mode, events)
            return () => { set.delete(handler) }
          }
        })
      }
    }
  }
}

function snapshot(data: FoliaFeatures, { key, events }: Beats) {
  const strikes = data.drums
  const voice = data.vocals
  const aligned = events.map(e => Number(e.kind === 'downbeat'))
  return {
    beats: events.length ? Object.freeze({
      key, times: Object.freeze(events.map(e => e.t)), strengths: Object.freeze(events.map(() => 1)),
      kinds: Object.freeze(aligned), downbeats: Object.freeze(events.filter((_, i) => aligned[i]).map(e => e.t))
    }) : null,
    drums: strikes ? Object.freeze({
      key, times: Object.freeze(strikes.map(hit => hit.time)), strengths: Object.freeze(strikes.map(hit => hit.strength)),
      kinds: Object.freeze(strikes.map(hit => hit.kind === 'kick' ? 0 : hit.kind === 'snare' ? 1 : 2))
    }) : null,
    vocals: voice && Number.isFinite(voice.start) && voice.start >= 0 && voice.start < 86400 ? Object.freeze({
      key, fps: 10, levels: Object.freeze(Array<number>(Math.round(10 * voice.start)).fill(0).concat(voice.levels))
    }) : null
  }
}
