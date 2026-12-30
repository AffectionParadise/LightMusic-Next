import type { Local } from '../../shared/model'
import type { QueueEdits } from '../../core/queueEdits'
import type { DeveloperRecorder } from '../diagnostics/recordings'
import { costs } from '../diagnostics/performance'
import type { Library } from '../library/library'
import type { PlaybackSession } from '../playback/session'
import type { SectionTimeline } from '../playback/sectionTimeline'
import type { configureStartup } from '../preferences/startup'
import type { PlayerWindows } from '../windows/playerWindows'

type RefreshServices = {
  lib: Pick<Library, 's' | 'queueSave' | 'later'> & { listening: Pick<Library['listening'], 'resetClock'> }
  queueEdits: Pick<QueueEdits, 'sync' | 'order' | 'save'>
  playback: Pick<PlaybackSession, 'sync' | 'syncNext'> & { recording: () => Local | undefined }
  player: Pick<PlayerWindows, 'sync' | 'refreshDock'>
  sectionTimeline: Pick<SectionTimeline, 'sync'>
  recorder: Pick<DeveloperRecorder, 'observe'>
  startup: {
    renderGpu: Pick<ReturnType<typeof configureStartup>['renderGpu'], 'sync'>
    mediaStartup: Pick<ReturnType<typeof configureStartup>['mediaStartup'], 'sync'>
  }
  isExiting: () => boolean
  syncShortcuts: () => void
  syncEnvironment: () => void
  syncThrottling: () => void
  syncAutoMix: () => void
  sleepBlocked: () => boolean
  notify: () => void
}

// 只有已装配的播放会话可发起刷新。计时器阻止预加载时，同一轮发布的下一首也必须为空。
export function createPlayerRefresh({
  lib, queueEdits, playback, player, sectionTimeline, recorder, startup, isExiting,
  syncShortcuts, syncEnvironment, syncThrottling, syncAutoMix, sleepBlocked, notify
}: RefreshServices) {
  const s = lib.s
  let blocked = false

  function publish() {
    if (isExiting()) return
    syncAutoMix()
    if (!isExiting()) notify()
  }

  function run() {
    if (isExiting()) return
    costs?.count('refresh')
    if (process.platform === 'darwin') player.refreshDock()
    syncShortcuts()
    syncEnvironment()
    if (isExiting()) return
    sectionTimeline.sync(s, playback.recording(), publish)
    if (isExiting()) return
    queueEdits.sync(s)
    lib.queueSave = queueEdits.save
    if (s.startupGpu !== undefined) {
      recorder.observe(s)
      s.gpuSaveFailed = startup.renderGpu.sync(s.prefs.gpuPreference) === false
      s.smtcSaveFailed = !startup.mediaStartup.sync(s.prefs.nativeSmtc)
      syncThrottling()
    }
    if (!s.playing || s.deferred || s.error) lib.listening.resetClock()
    playback.sync()
    if (isExiting()) return
    player.sync()
    // 原生窗口操作可能同步触发退出，不能在释放期间重新启动预热或写盘。
    if (isExiting()) return
    blocked = sleepBlocked()
    const next = blocked ? undefined : queueEdits.order.peek(s.queue, s.current, s.prefs.mode, 1, true)
    s.nextKey = next
    s.next = s.queue.find(x => x.key === next)?.id
    playback.syncNext(next)
    publish()
    if (!isExiting()) lib.later('refresh')
  }

  return { run, timerBlocksNext: () => blocked }
}
