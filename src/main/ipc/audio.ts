import type { PlaybackSession } from '../playback/session'
import type { Connections } from '../integrations/connections'
import type { MainWindowFor } from './mainWindow'
import { privateMode } from '../../shared/playHistory'
import { ipcMain } from 'electron'
import type { StemSource } from '../playback/stemSource'
import type { FoliaScanController } from '../playback/foliaScan'
import type { PlaybackTools } from '../playback/playbackTools'
import type { Clock } from '../../shared/model'
import { outputPreference } from '../../shared/output'
import { endpoints } from '../../services/media/endpoints'
import type { Output } from '../../services/media/wasapi'
import { isSingleRepeat } from '../../core/queue'
import type { Library } from '../library/library'
import type { AutoMix } from '../playback/autoMix'
import type { SectionTimeline } from '../playback/sectionTimeline'

export function connectAudio({
  lib,
  refresh,
  broadcast,
  windowFor,
  playback,
  tools,
  sink,
  connections,
  foliaScan,
  autoMix,
  stemSource,
  sectionTimeline,
  syncAutoMix,
  fallbackOutput,
  pauseLostOutput,
  sharedOutput,
  timerBlocksNext
}: {
  lib: Library
  refresh: () => void
  broadcast: (channel: string, value: unknown, aux?: boolean) => void
  windowFor: MainWindowFor
  playback: PlaybackSession
  tools: PlaybackTools
  sink: Output
  connections: Connections
  foliaScan: FoliaScanController
  autoMix: AutoMix
  stemSource: StemSource
  sectionTimeline: SectionTimeline
  syncAutoMix: () => void
  fallbackOutput: () => void
  pauseLostOutput: () => void
  sharedOutput: () => boolean
  timerBlocksNext: () => boolean
}) {
  const s = lib.s
  const { picker, video } = playback
  ipcMain.on('probed', (e, id, ok) => {
    if (windowFor(e)) video.complete(id, ok)
  })
  ipcMain.on('report', (e, key, event, msg, position) => {
    if (windowFor(e)) playback.report(key, event, msg, position)
  })
  ipcMain.handle('find-sources', (e, session, token, currentOnly) => {
    if (
      !windowFor(e) ||
      !Number.isSafeInteger(session) ||
      typeof token !== 'string' ||
      !token ||
      token.length > 64
    )
      throw Error('Invalid source request')
    return picker.findSources(session, token, currentOnly === true)
  })
  ipcMain.on('audio-warmed', (e, id, ok) => {
    if (windowFor(e)) picker.warmed(id, ok)
  })
  ipcMain.handle('inspect-source', (e, session, token, id) => {
    if (windowFor(e) && typeof id === 'string') return picker.inspect(session, token, id)
  })
  ipcMain.on('cancel-sources', (e, token) => {
    if (windowFor(e)) picker.cancel(token)
  })
  // 渲染端通知仅能选取已保存端点或系统默认值，用户已变更路由时丢弃旧快照。
  ipcMain.on('outputEvent', (e, event, preference) => {
    if (!windowFor(e) || preference !== outputPreference(s.prefs)) return
    const browser = s.prefs.output === 'browser'
    const key = browser ? 'device' : 'nativeDevice'
    if (event === 'failed' && !browser) return fallbackOutput()
    if (event === 'missing' || event === 'restored') {
      const missing = event === 'missing'
      if (!s.prefs[key] || !!s.deviceMissing === missing) return
      s.deviceMissing = missing
      if (missing) pauseLostOutput()
      if (missing && !s.prefs.restoreOutput) {
        s.prefs[key] = ''
        s.deviceMissing = false
      }
    } else if (event === 'default') {
      if (browser || (s.prefs[key] && !s.deviceMissing)) return
    } else if (event !== 'retry' || !s.outputFallback || browser) return
    if (!browser) {
      sink.stop(event)
      s.outputInfo = ''
      s.outputFallback = false
    }
    refresh()
  })
  ipcMain.handle('stem-window', async (e, session, index, native = false, shift = 0) => {
    if (
      !windowFor(e) ||
      typeof native !== 'boolean' ||
      !Number.isSafeInteger(session) ||
      session !== s.session ||
      !Number.isSafeInteger(index) ||
      index < -2 ||
      index > 160 ||
      !Number.isSafeInteger(shift)
    )
      return
    const local = playback.recording()
    const result = stemSource.window(s, local, session, index, native, shift)
    if (index === -1 && stemSource.active(s, local) && s.foliaScan?.status === 'analyzing') {
      foliaScan.stop()
      delete s.foliaScan
      broadcast('state', s)
    }
    if (index === -2) syncAutoMix()
    return result
  })
  ipcMain.handle('folia-window', (e, job, index, summary) =>
    windowFor(e) &&
    typeof job === 'string' &&
    job.length === 36 &&
    Number.isSafeInteger(index) &&
    index >= 0 &&
    index <= 162 &&
    s.prefs.foliaAnalysis === true &&
    !s.prefs.mixSuspend &&
    s.prefs.transition !== 'automix' &&
    s.foliaScan?.session === s.session &&
    !privateMode(s) &&
    !s.privateTrack
      ? foliaScan.window(job, index, summary)
      : undefined
  )
  ipcMain.handle('mix-window', (e, session, key, stamp) =>
    windowFor(e) ? autoMix.neuralWindow(s, session, key, stamp) : undefined
  )
  ipcMain.handle('endpoints', (e) => (windowFor(e) ? endpoints() : []))
  ipcMain.handle('captions', (e, revision) =>
    windowFor(e) && Number.isSafeInteger(revision) ? tools.get(revision) : []
  )
  ipcMain.on('pcm', (event, token, rate, bytes) => {
    if (
      !windowFor(event) ||
      token !== (s.pcmSession ?? s.session) ||
      !s.playing ||
      sharedOutput() ||
      !(bytes instanceof Uint8Array) ||
      bytes.length !== 4096
    )
      return
    sink.push(
      token,
      rate,
      s.prefs.autoRate ? 0 : s.prefs.rate,
      s.prefs.depth,
      s.prefs.output === 'exclusive',
      bytes,
      s.deviceMissing ? '' : s.prefs.nativeDevice,
      s.prefs.resampleQuality,
      s.prefs.lowLatency,
      s.prefs.outputPriority
    )
  })
  ipcMain.on('clock', (e, c: Clock) => {
    if (
      !windowFor(e) ||
      !c ||
      c.session !== s.session ||
      !Number.isFinite(c.time) ||
      !Number.isFinite(c.duration) ||
      (c.spectrumFrameId !== undefined && (!Number.isSafeInteger(c.spectrumFrameId) || c.spectrumFrameId < 1)) ||
      (c.sampleRate !== undefined &&
        (!Number.isFinite(c.sampleRate) || c.sampleRate < 8000 || c.sampleRate > 768000)) ||
      !Array.isArray(c.bins) ||
      c.bins.length > 512
    )
      return
    if (s.deferred || playback.external) return
    playback.recordListening(c.time)
    s.time = c.time
    connections.sample(c.bins)
    const durationKnown = !s.duration && c.duration > 0
    s.duration = c.duration || s.duration
    const repeatFadeReady = durationKnown && s.prefs.transition === 'crossfade' && isSingleRepeat(s)
    if (
      sectionTimeline.sample(s, c.time, c.bins) ||
      repeatFadeReady ||
      (durationKnown && s.prefs.transition === 'automix')
    ) {
      syncAutoMix()
      broadcast('state', s)
    }
    if (tools.tick()) return
    if (tools.sleep.sample(c.live === true, c.buffering === true)) return
    if (tools.sleep.plan.timer && timerBlocksNext() !== tools.sleep.blocked) refresh()
    broadcast('clock', c, true)
  })
}
