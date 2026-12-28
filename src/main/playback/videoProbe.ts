import type { BrowserWindow } from 'electron'
import type { State } from '../../shared/model'
import type { Local } from '../../shared/model'
import { NotAvailable } from '../../services/media/mediaPolicy'
import { serviceError, mediaIssue } from '../../services/online'

export type VideoProbe = ReturnType<typeof createVideoProbe>
export function createVideoProbe(s: State, mainWindow: () => BrowserWindow | undefined) {
  let probeId = 0
  let videoProbeIssue = ''
  let pendingProbe: { id: number; trackId: string; done: (value: boolean | undefined) => void } | undefined
  let pendingMedia: AbortController | undefined
  function abortProbe() {
    pendingMedia?.abort()
    pendingMedia = undefined
    const req = pendingProbe
    if (!req) return
    req.done(undefined)
    const main = mainWindow()
    if (main && !main.isDestroyed()) main.webContents.send('probe', { id: req.id })
  }
  function prepareVideo(id: string) {
    abortProbe()
    const win = mainWindow()
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return Promise.resolve(undefined)
    const track = s.tracks[id]
    return new Promise<boolean | undefined>((resolve) => {
      const token = ++probeId,
        session = s.session
      const timer = setTimeout(() => {
        done(false)
      }, 14500)
      function done(ok: boolean | undefined) {
        if (pendingProbe?.id !== token) return
        clearTimeout(timer)
        pendingProbe = undefined
        resolve(session === s.session && s.tracks[id] === track ? ok : undefined)
      }
      videoProbeIssue = ''
      pendingProbe = { id: token, trackId: id, done }
      win.webContents.send('probe', { id: token, track })
    })
  }
  const unavailableVideo = () =>
    videoProbeIssue ||
    (s.prefs.language === 'en'
      ? 'Video is unavailable. Playback unchanged.'
      : '视频不可用，原播放状态已保留')
  function reportFor(id: string, track: Local, preview?: string | null) {
    const probe =
      track.video && pendingProbe?.trackId === id && preview === String(pendingProbe.id)
        ? pendingProbe
        : undefined
    return (e?: unknown, timeout?: boolean) => {
      if (e && probe && pendingProbe === probe) {
        const en = s.prefs.language === 'en'
        if (track.source === 'YY' && serviceError(e, timeout) === 'offline') {
          videoProbeIssue = en
            ? 'YinYueTai video address unavailable. Playback unchanged.'
            : '音悦台视频地址已失效，原播放状态已保留'
        } else if (
          track.source === 'LZ' ||
          (track.source === 'YY' && serviceError(e, timeout) === 'certificate') ||
          (e instanceof NotAvailable &&
            (e.detail === 'video-address' || e.detail === 'yy-quality' || e.detail === 'migu-login'))
        ) {
          videoProbeIssue = mediaIssue(e, en, timeout)
        }
      }
    }
  }
  return {
    abortProbe,
    prepareVideo,
    unavailableVideo,
    reportFor,
    get pending() {
      return !!pendingProbe
    },
    begin() {
      abortProbe()
      return (pendingMedia = new AbortController())
    },
    finish(control: AbortController) {
      if (pendingMedia === control) pendingMedia = undefined
    },
    complete(id: unknown, ok: unknown) {
      if (pendingProbe && id === pendingProbe.id && typeof ok === 'boolean') pendingProbe.done(ok)
    }
  }
}
