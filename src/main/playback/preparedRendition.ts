import { isSingleRepeat } from '../../core/queue'
import type { Local, LxPlayback, State } from '../../shared/model'
import { NextSource, type NextRendition } from './nextSource'
import type { setupProtocol } from './media'

type Protocol = Parameters<typeof setupProtocol>

// 预备轨的查询、音质和失败回调都归同一队列项。接管前留存快照，切歌后再发布。
export function createPreparedRendition({
  s,
  lookup,
  recording,
  probeRecording,
  broadcast,
  adopt
}: {
  s: State
  lookup: (id: string) => Local | undefined
  recording: (id: string) => Local | undefined
  probeRecording: ConstructorParameters<typeof NextSource>[3]
  broadcast: (channel: string, value: unknown) => void
  adopt: (substitute: NextRendition) => void
}) {
  let nextSource: NextSource | undefined
  let nextQuality:
    | {
        track: Local
        id: string
        key?: string
        session: number
        label: string
        via?: string
        lx?: LxPlayback
      }
    | undefined
  function cancel() {
    nextSource?.cancel()
    nextSource = undefined
    nextQuality = undefined
  }
  function owns(id: string, session?: string | null) {
    return session === 'next-' + s.session && id === s.next
  }
  function delivered(id: string) {
    return nextSource?.matches(s, lookup(id)) && nextSource.selected
      ? nextSource.selected.track
      : recording(id)
  }
  function quality(id: string, track: Local, label: string, via?: string, lx?: LxPlayback) {
    if (track !== delivered(id)) return
    nextQuality = { id, track, key: s.nextKey, session: s.session, label, via, lx }
  }
  function watch(id: string, track: Local) {
    const view = s.autoMix
    return (error?: unknown) => {
      // 同曲过渡可能早于备用轨打开就绪，备用解码器加载失败时不得标记方案可用。
      const repeat = isSingleRepeat(s)
      if (
        error &&
        view &&
        s.autoMix === view &&
        (view.status === 'analyzing' || (repeat && view.status === 'ready')) &&
        s.session === view.session &&
        s.nextKey === view.key &&
        id === s.next &&
        recording(id) === track
      ) {
        view.status = 'preloadFailed'
        view.plan = undefined
        broadcast('state', s)
      }
    }
  }
  const prepareNext: NonNullable<Protocol[10]> = (track, session) => {
    if (
      !s.nextKey ||
      session !== 'next-' + s.session ||
      track !== lookup(s.next ?? '') ||
      !s.prefs.autoSwitch ||
      (!s.playing && !nextSource) ||
      s.deferred ||
      s.stopping ||
      s.error
    )
      return
    return (nextSource ??= new NextSource(s.session, s.nextKey, track, probeRecording))
  }
  function syncNext(next: string | undefined) {
    if (nextSource && !nextSource.matches(s, lookup(s.next ?? ''))) cancel()
    if (
      nextQuality &&
      (nextQuality.session !== s.session ||
        nextQuality.key !== next ||
        nextQuality.track !== delivered(nextQuality.id))
    )
      nextQuality = undefined
  }
  function takeNext(key: string, id: string | undefined) {
    const previousSession = s.session
    const substitute =
      nextSource?.matches(s, lookup(id ?? '')) && nextSource.key === key ? nextSource.selected : undefined
    const quality = id && nextQuality?.track === delivered(id) ? nextQuality : undefined
    return () => {
      s.transitionFrom = previousSession
      if (substitute) adopt(substitute)
      if (quality && quality.key === key && quality.id === id && quality.session === previousSession) {
        s.actualQuality = quality.label
        s.embeddedSource = quality.via
        s.lxPlayback = quality.lx
      }
    }
  }
  return { prepareNext, syncNext, takeNext, owns, quality, watch, cancel }
}
