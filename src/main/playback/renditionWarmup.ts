import type { BrowserWindow } from 'electron'
import type { Local, LxPlayback, State } from '../../shared/model'
import { preferredAudio, deliveredLevel, streamTier, type AudioLevel } from '../../shared/quality'
import { belowPreference } from '../../core/playbackChoice'

// 独立媒体元素在当前播放位置解码目标录音前保持原流。仅自动升级须达到首选档位，手选可主动降档。
export type WarmTrack = {
  level?: AudioLevel
  upgrade: boolean
  id: string
  track: Local
  label?: string
  via?: string
  lx?: LxPlayback
  take: () => boolean
  cancel: () => void
  done: (ok: boolean) => void
}

export function createRenditionWarmup(s: State, mainWindow: () => BrowserWindow | undefined) {
  let warming: WarmTrack | undefined
  let warmSequence = 0
  function warmTrack(
    track: Local,
    signal: AbortSignal,
    upgrade: boolean,
    level?: AudioLevel,
    expected?: AudioLevel
  ) {
    signal.throwIfAborted()
    warming?.cancel()
    const win = mainWindow()
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return
    const currentWindow = win
    const main = currentWindow.webContents
    const id = 'handoff-' + ++warmSequence
    const session = s.session
    const key = s.current
    return new Promise<WarmTrack | undefined>((resolve) => {
      let ready = false
      function release() {
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        warming = undefined
      }
      function cancel() {
        if (warming !== item) return
        release()
        try {
          if (!main.isDestroyed()) main.send('warm-audio', { id, session, cancel: true })
        } catch {
          // 旧窗口可能正被销毁，不把取消消息发给新窗口。
        }
        resolve(undefined)
      }
      function eligible() {
        return (
          !signal.aborted &&
          s.current === key &&
          mainWindow() === currentWindow &&
          !currentWindow.isDestroyed() &&
          currentWindow.webContents === main &&
          !main.isDestroyed() &&
          s.playing &&
          s.session === session &&
          (expected === undefined || deliveredLevel(item.label) === expected) &&
          (!upgrade ||
            (s.prefs.autoUpgrade &&
              belowPreference(s.actualQuality, preferredAudio(s.prefs)) &&
              streamTier(item.label) &&
              !belowPreference(item.label, preferredAudio(s.prefs))))
        )
      }
      function done(ok: boolean) {
        if (warming !== item) return
        if (!ok || !eligible()) return cancel()
        ready = true
        resolve(item)
      }
      // 窗口确认就绪和播放会话实际接管之间仍可切歌、取消或重建窗口。
      function take() {
        if (warming !== item || !ready) return false
        if (!eligible()) {
          cancel()
          return false
        }
        release()
        return true
      }
      const item: WarmTrack = { id, track, done, cancel, take, upgrade, level }
      const timer = setTimeout(cancel, 8500)
      warming = item
      signal.addEventListener('abort', cancel, { once: true })
      try {
        main.send('warm-audio', { id, session, duration: track.duration })
      } catch {
        cancel()
      }
    })
  }

  return {
    warmTrack,
    get current() {
      return warming
    }
  }
}
