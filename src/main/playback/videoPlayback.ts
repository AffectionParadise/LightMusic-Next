import { active, type State } from '../../shared/model'
import type { QueueEdits, QueueSnapshot } from '../../core/queueEdits'
import type { Failures } from '../../core/failures'
import type { PlaybackSleep } from './playbackSleep'
import type { VideoProbe } from './videoProbe'

// 视频插播独占被中断的队列快照。手选音乐时丢弃快照，关闭视频时仅恢复一次。
export function createVideoPlayback({
  s,
  queueEdits,
  video,
  sleep,
  failures,
  select,
  refresh,
  fail
}: {
  s: State
  queueEdits: QueueEdits
  video: Pick<VideoProbe, 'prepareVideo' | 'unavailableVideo'>
  sleep: Pick<PlaybackSleep, 'plan' | 'end'>
  failures: Failures
  select: (key: string, play?: boolean, time?: number, options?: { requested?: boolean }) => void
  refresh: () => void
  fail: (message: string) => void
}) {
  const { order } = queueEdits
  const { prepareVideo, unavailableVideo } = video
  function rememberMusic(playing = s.playing) {
    if (active(s) && !active(s).video) interrupted = { ...queueEdits.snapshot(s), playing }
  }
  let interrupted: (QueueSnapshot & { playing: boolean }) | undefined
  function finishVideo() {
    if (!active(s)?.video) return
    const before = interrupted
    interrupted = undefined
    if (before) {
      s.queue = before.queue
      order.restore(before.plan, before.queue, before.current)
      queueEdits.invalidate()
      select(before.current, before.playing && s.prefs.resumeVideo, before.time)
    } else {
      select('')
    }
    refresh()
  }
  async function advanceVideo(key: string, auto: boolean, requested = false) {
    const session = s.session
    const start = s.queue.findIndex((e) => e.key === key)
    if (start < 0) return
    const list = s.queue.slice(start).filter((e) => s.tracks[e.id]?.video)
    const max = auto && s.prefs.videoMode === 'next' && s.prefs.skipFailed ? 1 + s.prefs.skipLimit : 1
    for (const { key: target, id } of list.slice(0, max)) {
      const ok = await prepareVideo(id)
      if (
        ok === undefined ||
        session !== s.session ||
        !s.queue.some((e) => e.key === target && e.id === id)
      )
        return
      if (!ok) continue
      // 失败的音频项请求视频回退时可能已暂停，仅在探测期间播放停止才丢弃。
      if (auto && !s.playing && (!s.error || s.tools?.sleepResult)) return
      rememberMusic(!auto && s.playing)
      select(target, true, 0, { requested })
      order.reset(target)
      refresh()
      return
    }
    if (!auto) return unavailableVideo()
    sleep.end('failed')
    s.playing = false
    fail(s.prefs.language === 'en' ? 'No playable video found' : '没有可继续播放的视频')
  }
  function ended() {
    if (s.prefs.videoMode === 'repeat') {
      select(s.current)
      refresh()
      return
    }
    if (s.prefs.videoMode === 'next') {
      const next = s.queue
        .slice(s.queue.findIndex((e) => e.key === s.current) + 1)
        .find((e) => s.tracks[e.id]?.video)
      if (next) {
        void advanceVideo(next.key, true)
        return
      }
    }
    sleep.end('empty')
    s.playing = false
    refresh()
  }
  function failed() {
    if (sleep.plan.waitingKey) {
      sleep.end('failed')
      fail(s.prefs.language === 'en' ? 'Track unavailable' : '当前曲目播放失败')
      return
    }

    if (s.playing && s.prefs.skipFailed && s.prefs.videoMode === 'next') {
      const next = failures.next(
        s.queue.filter((e) => s.tracks[e.id]?.video),
        s.current,
        102,
        order,
        s.prefs.skipLimit
      )
      if (next) {
        void advanceVideo(next, true)
        return
      }
    }
    sleep.end('failed')
    s.playing = false
    fail('视频当前无法播放，请检查格式或可用画质')
  }
  function discardVideo() {
    interrupted = undefined
  }
  return { rememberMusic, discardVideo, finishVideo, advanceVideo, ended, failed }
}
