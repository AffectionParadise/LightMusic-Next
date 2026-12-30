import type { Local, Prefs, State } from '../../shared/model'
import { active } from '../../shared/model'
import type { Library } from '../library/library'
import type { VideoProbe } from './videoProbe'
import type { AudioLevel } from '../../shared/quality'
import { preferredAudio, streamTier } from '../../shared/quality'
import { improvesPlayback } from '../../core/playbackChoice'
import { matchesPlaybackRequest } from './requestIdentity'
import { transientStreamError } from './openStream'
import { trackChanged } from '../../core/queueTransfer'
import type { MediaCallbacks } from './mediaCallbacks'
import type { createPreparedRendition } from './preparedRendition'
import type { WarmTrack } from './renditionWarmup'
import { NotAvailable } from '../../services/media/mediaPolicy'
import { mediaIssue } from '../../services/media/streamErrors'

type PreparedProtocol = Pick<ReturnType<typeof createPreparedRendition>, 'owns' | 'quality' | 'watch'>
type WarmupProtocol = { readonly current: WarmTrack | undefined }
export type RenditionError = { session: number; reason: string; providerPlayer: boolean; transient: boolean }
export type RenditionProtocol = Pick<MediaCallbacks, 'prefs' | 'quality' | 'watch'>

/** 按当前预备轨、接管标识和替代录音解析媒体请求的归属。 */
export function createRenditionLookup({
  s,
  lib,
  warmup,
  getReplacement
}: {
  s: State
  lib: Pick<Library, 'data'>
  warmup: WarmupProtocol
  getReplacement: () => Local | undefined
}): MediaCallbacks['get'] {
  return (id) => {
    const warming = warmup.current
    if (warming?.id === id) return warming.track
    // 恢复原录音后仍通过预备标识提供服务，包括接管后的解码器发起的范围请求。
    if (s.handoff === id) id = active(s)?.id || ''
    const replacement = getReplacement()
    return replacement && active(s)?.id === id ? replacement : lib.data[id]
  }
}

/** 把媒体协议回调集中在音源协议层，切换编排只保留请求和交接顺序。 */
export function createRenditionProtocol({
  s,
  lib,
  video,
  isClosed,
  prepared,
  warmup,
  getReplacement,
  playbackPrefs,
  playbackLevel,
  checkPlaybackQuality,
  broadcast,
  onMediaError
}: {
  s: State
  lib: Pick<Library, 'data' | 'later'>
  video: Pick<VideoProbe, 'reportFor'>
  isClosed: () => boolean
  prepared: PreparedProtocol
  warmup: WarmupProtocol
  getReplacement: () => Local | undefined
  playbackPrefs: (level?: AudioLevel) => Prefs
  playbackLevel: () => AudioLevel | undefined
  checkPlaybackQuality: () => boolean | undefined
  broadcast: (channel: string, value: unknown, aux?: boolean) => void
  onMediaError: (value: RenditionError | undefined) => void
}): RenditionProtocol {
  // 同一队列项原地换源时，会话号和录音都可能不变，只有接管后的解码器可以回写。
  function ownerOf(requestId: string, track: Local, session?: string | null) {
    if (isClosed() || !matchesPlaybackRequest(s, session)) return
    const id = active(s)?.id
    if (!id || requestId !== (s.handoff ?? id)) return
    const replacement = getReplacement()
    if ((replacement || lib.data[id]) === track) return { id, replacement }
  }

  const prefs: MediaCallbacks['prefs'] = (id) => {
    const warming = warmup.current
    if (id && warming?.id === id) return playbackPrefs(warming.level)
    return id && (id === s.handoff || id === active(s)?.id) ? playbackPrefs(playbackLevel()) : s.prefs
  }

  const quality: MediaCallbacks['quality'] = (id, track, label, via, lx, session, delivery) => {
    if (isClosed()) return
    if (prepared.owns(id, session)) return prepared.quality(id, track, label, via, lx)
    const warming = warmup.current
    if (warming?.id === id && warming.track === track) {
      if (!matchesPlaybackRequest(s, session)) return
      const measured = streamTier(label)
      if (!warming.label || measured) Object.assign(warming, { label, via, lx })
      if (warming.upgrade && measured && !improvesPlayback(s.actualQuality, label, preferredAudio(s.prefs)))
        warming.done(false)
      return
    }
    const owner = ownerOf(id, track, session)
    if (!owner) return
    if (id === s.handoff || (owner.replacement && s.transitionFrom != null)) {
      // 跳转后的范围响应可能只有容器名，不能抹掉同一解码器已验证的码率。
      if (s.actualQuality && !streamTier(label) && streamTier(s.actualQuality)) label = s.actualQuality
    }
    if (
      (!label && !via && !lx && !s.lxPlayback && !delivery) ||
      (s.actualQuality === label &&
        s.biliDelivery === delivery &&
        s.embeddedSource === via &&
        s.lxPlayback?.used === lx?.used &&
        s.lxPlayback?.name === lx?.name &&
        s.lxPlayback?.httpStatus === lx?.httpStatus)
    )
      return
    s.lxPlayback = lx
    s.embeddedSource = via
    s.actualQuality = label
    s.biliDelivery = delivery
    if (checkPlaybackQuality()) return
    if (
      label &&
      !owner.replacement &&
      !track.video &&
      track.source &&
      s.tracks[owner.id] &&
      (!via || via === track.source)
    ) {
      track.lastQuality = s.tracks[owner.id].lastQuality = label
      trackChanged(s, owner.id)
      lib.later()
    }
    broadcast('state', s)
  }

  const watch: MediaCallbacks['watch'] = (id, track, requestSession, preview) => {
    if (isClosed()) return () => {}
    if (preview == null && prepared.owns(id, requestSession)) {
      const notify = prepared.watch(id, track)
      return (error) => {
        if (!isClosed()) notify(error)
      }
    }
    const session = s.session
    const handoff = s.handoff
    const entry = s.current
    const report = video.reportFor(id === handoff ? active(s)?.id || '' : id, track, preview)
    return (e, timeout) => {
      if (isClosed()) return
      report(e, timeout)
      if (preview != null || s.handoff !== handoff || s.current !== entry || s.session !== session) return
      if (!ownerOf(id, track, requestSession)) return
      onMediaError(
        e
          ? {
              session,
              reason: mediaIssue(e, s.prefs.language === 'en', timeout),
              transient: !!timeout || transientStreamError(e),
              providerPlayer:
                e instanceof NotAvailable &&
                ((track.source === 'ME' && e.detail === 'protected') ||
                  (track.source === 'XM' && e.detail === 'xm-player'))
            }
          : undefined
      )
    }
  }

  return { prefs, quality, watch }
}
