import { active } from '../../shared/model'
import { privateMode } from '../../shared/playHistory'
import { isXmLive } from '../../shared/ximalaya'
import { sourceManifest } from '../../shared/sources'
import { Failures } from '../../core/failures'
import type { QueueEdits } from '../../core/queueEdits'
import type { Library } from '../library/library'
import type { PlaybackSleep } from './playbackSleep'
import type { VideoProbe } from './videoProbe'

// 统一处理主解码器与站点播放器的开始、失败和完播。延时跳过仅对原失败的会话有效。
export function createPlaybackOutcomes({
  lib,
  queueEdits,
  sleep,
  video,
  refresh,
  select,
  advanceVideo,
  checkPlaybackQuality
}: {
  lib: Pick<Library, 's' | 'data' | 'later' | 'historyBook'>
  queueEdits: Pick<QueueEdits, 'order' | 'failure'>
  sleep: Pick<PlaybackSleep, 'plan' | 'end'>
  video: Pick<VideoProbe, 'pending'>
  refresh: () => void
  select: (key: string, play: boolean, time: number, options: { afterFailure: true }) => void
  advanceVideo: (key: string, auto: boolean) => void
  checkPlaybackQuality: () => void
}) {
  const s = lib.s
  const { order } = queueEdits
  const failures = new Failures()
  function fail(msg: string, playbackErrorId?: string) {
    s.playbackErrorId = playbackErrorId
    s.error = msg
    refresh()
  }
  let failureTimer: ReturnType<typeof setTimeout> | undefined
  function cancelSkip() {
    clearTimeout(failureTimer)
    failureTimer = undefined
  }
  function playbackFailure(reason: string) {
    if (failureTimer) return
    queueEdits.failure(s.current, true)
    lib.historyBook.finish('failed')
    const session = s.session
    s.playing = false
    const t = active(s)
    const skip =
      !sleep.plan.waitingKey &&
      s.prefs.skipFailed &&
      s.queue.length >= 2 &&
      ![100, 101].includes(s.prefs.mode)
    if (!skip) sleep.end('failed')
    fail(reason, t?.source && sourceManifest(t.source)?.group === 'program' ? t.id : undefined)
    if (!skip) return
    failureTimer = setTimeout(() => {
      failureTimer = undefined
      if (s.session !== session || !s.error || s.playing || !s.prefs.skipFailed || video.pending) return
      const next = failures.next(s.queue, s.current, s.prefs.mode, order, s.prefs.skipLimit)
      if (
        !next ||
        (sleep.plan.remainingTracks && isXmLive(lib.data[s.queue.find((e) => e.key === next)?.id ?? '']))
      ) {
        if (sleep.end(next ? 'live' : 'failed')) refresh()
        return
      }
      const item = s.queue.find((e) => e.key === next)
      if (item && s.tracks[item.id]?.video) {
        void advanceVideo(next, true)
        return
      }
      select(next, true, 0, { afterFailure: true })
      refresh()
    }, s.prefs.failedSkipSeconds * 1000)
  }
  function playbackStarted() {
    if (s.startedSession !== s.session) order.started(s.current)
    queueEdits.failure(s.current, false)
    s.startedSession = s.session
    checkPlaybackQuality()
    failures.reset()
    const t = active(s)
    if (!t) return
    lib.historyBook.begin(t, !!lib.data[t.id]?.episodeReceipt)
    s.error = ''
    refresh()
  }
  function completedEpisode() {
    if (s.privateTrack || privateMode(s)) return
    const id = active(s)?.id
    const receipt = id && lib.data[id]?.episodeReceipt
    if (receipt && s.duration > 0 && s.time >= s.duration - Math.min(8, s.duration * 0.1)) {
      receipt.finished = Date.now()
      lib.later()
    }
  }
  return { failures, fail, cancelSkip, playbackFailure, playbackStarted, completedEpisode }
}
