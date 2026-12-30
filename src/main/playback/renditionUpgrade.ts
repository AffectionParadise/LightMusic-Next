import { active, type State, type Local } from '../../shared/model'
import { preferredAudio, deliveredLevel, type AudioLevel } from '../../shared/quality'
import { sourceManifest } from '../../shared/sources'
import { belowPreference, improvesPlayback } from '../../core/playbackChoice'
import { confirmRendition } from './confirmRendition'
import type { RenditionError } from './renditionProtocol'
import type { createRenditionWarmup } from './renditionWarmup'

export function createRenditionUpgrade(s: State, { warmup, select, refresh, start, mediaError, hasReplacement, blocked }: {
  warmup: ReturnType<typeof createRenditionWarmup>
  select: (key: string, play: boolean, time: number) => void
  refresh: () => void
  start: () => void
  mediaError: () => RenditionError | undefined
  hasReplacement: () => boolean
  blocked: () => boolean
}) {
  // 音质检查为可选操作，不得中断可用流、覆盖手选项或在恢复原流后循环重试。
  let checkedSession = -1
  let recoveredSession = -1
  let upgradeOrigin: { session: number; label: string | undefined } | undefined
  let upgradeTask: AbortController | undefined
  let seekRetry: { timer: NodeJS.Timeout; ready: Promise<boolean>; finish: (ok: boolean) => void } | undefined
  function cancelSeekRetry() {
    if (!seekRetry) return
    clearTimeout(seekRetry.timer)
    seekRetry.finish(false)
    seekRetry = undefined
  }
  function checkPlaybackQuality() {
    if (!s.playing || s.stopping) return
    // 暂停时只记录最新回报，恢复播放时再决定是否要退回原轨。
    if (upgradeOrigin?.session === s.session && deliveredLevel(s.actualQuality) !== undefined)
      return restoreAfterUpgrade(s.actualQuality)
    const t = active(s)
    if (
      !s.prefs.autoUpgrade ||
      seekRetry ||
      blocked() ||
      s.session !== s.startedSession ||
      checkedSession === s.session ||
      hasReplacement() ||
      !t?.source ||
      sourceManifest(t.source)?.group === 'program' ||
      !!t.programId ||
      t.video ||
      !t.title ||
      !t.artist ||
      !t.album ||
      !(t.duration > 0) ||
      !belowPreference(s.actualQuality, preferredAudio(s.prefs))
    )
      return
    checkedSession = s.session
    start()
  }
  function restoreAfterUpgrade(label?: string) {
    if (s.session !== upgradeOrigin?.session || !hasReplacement() || !s.playing) return false
    // 续播只和接管前的实测档位比较。解码失败时即使之前测得高码率也要恢复原录音。
    if (label && improvesPlayback(upgradeOrigin.label, label, preferredAudio(s.prefs))) return false
    // 高档范围请求的重试也失败时先恢复可播原轨。只有连接错误允许恢复后再核验一次，避免来回切换。
    const lastMediaError = mediaError()
    const retry = !label && s.session !== recoveredSession && s.prefs.connectionRetries > 0 &&
      s.prefs.autoUpgrade && lastMediaError?.session === s.session && lastMediaError.transient
    select(s.current, true, s.time)
    if (retry) recoveredSession = s.session
    else checkedSession = s.session
    refresh()
    return true
  }
  function beforeSeek() {
    // 目录和探测与进度无关。只有预热已绑定旧位置时才撤销，连续拖动结束后只复核一次。
    if (seekRetry) seekRetry.timer.refresh()
    else if (warmup.current?.upgrade) {
      let finish!: (ok: boolean) => void
      const ready = new Promise<boolean>(resolve => { finish = resolve })
      const timer = setTimeout(() => {
        seekRetry = undefined
        finish(true)
      }, 350)
      seekRetry = { timer, ready, finish }
      warmup.current.cancel()
    }
  }
  function confirm(
    eligible: Local[], preferred: AudioLevel, signal: AbortSignal,
    probe: Parameters<typeof confirmRendition>[3], cancelled: () => boolean
  ) {
    return confirmRendition(
      eligible, preferred, signal, probe, s.actualQuality, async item => {
        // 拖动只使旧位置的解码失效，保留本轮已经核验的录音和档位。新解码器仍须回报实际音质。
        while (!cancelled() && s.playing && s.prefs.autoUpgrade &&
               belowPreference(s.actualQuality, preferredAudio(s.prefs))) {
          const ready = await warmup.warmTrack(item.track, signal, true, item.request)
          if (!seekRetry) return ready
          ready?.cancel()
          if (!(await seekRetry.ready)) return
        }
      }
    )
  }
  function pause() {
    if (upgradeTask) checkedSession = -1
  }
  function interrupt(recheck = false) {
    cancelSeekRetry()
    if (recheck) pause()
    upgradeTask?.abort()
  }
  return {
    checkPlaybackQuality, restoreAfterUpgrade, beforeSeek, confirm, cancelSeekRetry, interrupt, pause,
    begin(task: AbortController) { upgradeTask = task },
    finish(task: AbortController) { if (upgradeTask === task) upgradeTask = undefined },
    adopted(label: string | undefined, upgraded: boolean) {
      upgradeOrigin = upgraded ? { session: s.session, label } : undefined
    },
    reset() { upgradeOrigin = undefined },
    preferencesChanged() {
      interrupt()
      checkedSession = -1
      checkPlaybackQuality()
    }
  }
}
