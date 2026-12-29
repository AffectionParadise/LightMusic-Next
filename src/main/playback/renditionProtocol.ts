import type { Local, LxPlayback, Prefs, State } from '../../shared/model'
import { active } from '../../shared/model'
import type { Library } from '../library/library'
import type { VideoProbe } from './videoProbe'
import type { AudioLevel } from '../../shared/quality'
import { preferredAudio, streamTier } from '../../shared/quality'
import { improvesPlayback } from '../../core/playbackChoice'
import { matchesPlaybackRequest } from './requestIdentity'
import { trackChanged } from '../../core/queueTransfer'
import type { setupProtocol } from './media'
import type { WarmTrack } from './renditionWarmup'
import { NotAvailable } from '../../services/media/mediaPolicy'
import { mediaIssue } from '../../services/online'

type Protocol = Parameters<typeof setupProtocol>

type PreparedProtocol = {
  owns: (id: string, session?: string | null) => boolean
  quality: (id: string, track: Local, label: string, via?: string, lx?: LxPlayback) => void
  watch: (id: string, track: Local) => (error?: unknown) => void
}

type WarmupProtocol = { readonly current: WarmTrack | undefined }

export type RenditionProtocol = {
  prefs: Protocol[4]
  quality: Protocol[5]
  watch: NonNullable<Protocol[6]>
}

/** 按当前预备轨、接管标识和替代录音解析媒体请求的归属。 */
export function createRenditionLookup({
  s,
  lib,
  warmup,
  getReplacement
}: {
  s: State
  lib: Library
  warmup: WarmupProtocol
  getReplacement: () => Local | undefined
}): Protocol[2] {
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
  lib: Library
  video: VideoProbe
  prepared: PreparedProtocol
  warmup: WarmupProtocol
  getReplacement: () => Local | undefined
  playbackPrefs: (level?: AudioLevel) => Prefs
  playbackLevel: () => AudioLevel | undefined
  checkPlaybackQuality: () => boolean | undefined
  broadcast: (channel: string, value: unknown, aux?: boolean) => void
  onMediaError: (value: { session: number; reason: string; providerPlayer: boolean } | undefined) => void
}): RenditionProtocol {
  const prefs: Protocol[4] = (id) => {
    const warming = warmup.current
    if (id && warming?.id === id) return playbackPrefs(warming.level)
    return id && (id === s.handoff || id === active(s)?.id) ? playbackPrefs(playbackLevel()) : s.prefs
  }

  const quality: Protocol[5] = (id, track, label, via, lx, session, delivery) => {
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
    if (id === s.handoff) {
      id = active(s)?.id || ''
      // 跳转后的范围响应可能只有容器名，不能抹掉同一解码器已验证的码率。
      if (s.actualQuality && !streamTier(label) && streamTier(s.actualQuality)) label = s.actualQuality
    }
    const replacement = getReplacement()
    if (
      !matchesPlaybackRequest(s, session) ||
      (!label && !via && !lx && !s.lxPlayback && !delivery) ||
      active(s)?.id !== id ||
      (replacement || lib.data[id]) !== track ||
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
      !replacement &&
      !track.video &&
      track.source &&
      s.tracks[id] &&
      (!via || via === track.source)
    ) {
      track.lastQuality = s.tracks[id].lastQuality = label
      trackChanged(s, id)
      lib.later()
    }
    broadcast('state', s)
  }

  const watch: NonNullable<Protocol[6]> = (id, track, requestSession, preview) => {
    if (prepared.owns(id, requestSession)) return prepared.watch(id, track)
    if (id === s.handoff) id = active(s)?.id || ''
    const session = s.session
    const handoff = s.handoff
    const entry = s.current
    const report = video.reportFor(id, track, preview)
    return (e, timeout) => {
      report(e, timeout)
      // 预览、旧会话和未接管的预备轨不能改变当前录音的失败原因。
      if (preview != null || !matchesPlaybackRequest(s, requestSession)) return
      if (s.handoff !== handoff || s.current !== entry) return
      const replacement = getReplacement()
      if (s.session !== session || active(s)?.id !== id || (replacement || lib.data[id]) !== track) return
      onMediaError(
        e
          ? {
              session,
              reason: mediaIssue(e, s.prefs.language === 'en', timeout),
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
