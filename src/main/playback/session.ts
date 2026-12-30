import type { Prefs } from '../../shared/model'
import type { SongLyrics } from './songLyrics'
import { createVideoPlayback } from './videoPlayback'
import { createVideoProbe } from './videoProbe'
import { createRenditions } from './renditions'
import { dashTier } from '../../shared/bili'
import { privateMode } from '../../shared/playHistory'
import { ask } from '../decision'
import { isXmLive } from '../../shared/ximalaya'
import type { BrowserWindow } from 'electron'
import type { FoliaScanController } from './foliaScan'
import type { PlaybackTools } from './playbackTools'
import { active, type Command, type Local } from '../../shared/model'
import { createPlaybackOutcomes } from './playbackOutcomes'
import { lyricText, lyricGraphic, placeCurrentLyric } from '../work'
import type { Output } from '../../services/media/wasapi'
import { releaseStreams } from '../../services/media/hls'
import { createProviderPlayback } from './providerPlayback'
import { entries, isSingleRepeat } from '../../core/queue'
import { preparedPosition } from './preparedTransition'
import type { QueueEdits } from '../../core/queueEdits'
import type { Library } from '../library/library'
import type { AutoMix } from './autoMix'
import { resetTrackEffects } from '../../shared/effects'
import type { StyleDirector } from './styleDirector'
import { readingCommand } from '../preferences/readingCommands'

export type PlaybackSession = ReturnType<typeof createPlaybackSession>

function localAudio(track?: Local) {
  return !!track?.path && !track.remote && !track.source && !track.video
}

export function createPlaybackSession({
  lib,
  refresh,
  broadcast,
  isExiting,
  dir,
  tools,
  queueEdits,
  sink,
  styleDirector,
  autoMix,
  foliaScan,
  songLyrics,
  mainWindow,
  bring,
  sharedOutput
}: {
  lib: Library
  refresh: () => void
  broadcast: (channel: string, value: unknown, aux?: boolean) => void
  isExiting: () => boolean
  dir: string
  tools: PlaybackTools
  queueEdits: QueueEdits
  sink: Output
  styleDirector: StyleDirector
  autoMix: AutoMix
  foliaScan: FoliaScanController
  songLyrics: SongLyrics
  mainWindow: () => BrowserWindow | undefined
  bring: () => void
  sharedOutput: () => boolean
}) {
  const s = lib.s
  const order = queueEdits.order
  const video = createVideoProbe(s, mainWindow)
  const { failures, fail, cancelSkip, playbackFailure, playbackStarted, completedEpisode } =
    createPlaybackOutcomes({
      lib, queueEdits, sleep: tools.sleep, video, refresh, select,
      advanceVideo: (key, auto) => void videos.advanceVideo(key, auto),
      checkPlaybackQuality: () => source.checkPlaybackQuality()
    })
  let closed = false
  const provider = createProviderPlayback({
    s, dir, isExiting, refresh, broadcast, playbackStarted, playbackFailure, recordListening,
    completedEpisode,
    open() {
      clearPlaybackSource()
      const session = reopen()
      sink.stop()
      return session
    },
    tick: () => tools.tick(),
    advance: () => void move(1, true)
  })
  const { abortProbe } = video
  const videos = createVideoPlayback({ s, queueEdits, video, sleep: tools.sleep, failures, select, refresh, fail })
  const { advanceVideo, finishVideo, rememberMusic, discardVideo } = videos
  const source = createRenditions({
    lib,
    refresh,
    broadcast,
    sink,
    autoMix,
    foliaScan,
    mainWindow,
    video,
    songLyrics,
    select,
    cancelSkip,
    startMePlayback: () => provider.start(lib.data[active(s)?.id ?? '']),
    playbackFailure,
    reopen
  })
  const { checkPlaybackQuality, clearPlaybackSource, switchSource, recoverAudio } = source
  function reopen() {
    s.transitionFrom = undefined
    styleDirector.reopen(++s.session)
    songLyrics.reopen(lib.data[active(s)?.id ?? ''])
    return s.session
  }
  function select(
    key: string,
    play = true,
    time = 0,
    options: {
      afterFailure?: boolean
      prepared?: boolean
      explicit?: boolean
      requested?: boolean
      startup?: boolean
      auto?: boolean
      localStep?: boolean
    } = {}
  ) {
    const { afterFailure, prepared, explicit, requested } = options
    play = tools.sleep.select(key, play, !!requested)
    const hold = options.localStep && !prepared && key !== s.current && play && s.playing &&
      !s.stopping && !s.error && !s.mePlayback && !s.deviceMissing && !s.outputFallback &&
      s.prefs.output === 'exclusive' && s.outputInfo && s.startedSession === s.session &&
      s.pcmSession === undefined && localAudio(lib.data[active(s)?.id ?? ''])
    if (key !== s.current) lib.historyBook.finish('changed')
    order.loading(key)
    if (provider.active) provider.close()
    s.stopping = false
    // 已接管的解码器正在向同一混音器供流，重叠结束前保持原生进程、工作线程令牌及两份 HLS 清单有效。
    if (prepared) {
      s.pcmSession ??= s.session
      releaseStreams(new Set([active(s)?.id ?? '', s.next ?? '']))
    } else {
      s.pcmSession = undefined
      if (!hold || !sink.holdExclusive(s.session, s.session + 1)) sink.stop()
      s.outputInfo = ''
      releaseStreams()
    }
    abortProbe()
    cancelSkip()
    if (!afterFailure) failures.reset()
    source.cancel()
    // 备用轨已通过队列标识打开实际录音。保留映射供范围读取，撤销一次性预备标识。
    const repeat = prepared && key === s.current && isSingleRepeat(s)
    if (repeat) s.handoff = undefined
    else clearPlaybackSource()
    const t = lib.data[s.queue.find((e) => e.key === key)?.id ?? '']
    if (
      t &&
      !t.video &&
      (key !== s.current || (options.startup && s.prefs.foliaDisplay.director?.strategy === 'bpm'))
    )
      styleDirector.begin(
        s.prefs,
        t,
        s.session + 1,
        privateMode(s) || !!s.privateTrack,
        t.playbackNotes?.measurement?.bpm
      )
    else styleDirector.cancel()
    s.styleTempo = styleDirector.status
    if (!s.prefs.keepEffects && t && !t.video && key !== s.current && s.current) {
      resetTrackEffects(s.prefs)
      lib.deviceEffects.afterTrackReset(s.prefs)
    }
    s.songReadings = t ? lib.readings.get(t.id) : undefined
    s.autoAdvanceFrom = options.auto && key !== s.current ? s.session : undefined
    s.transitionFrom = undefined
    const adjusted = tools.start(t, key, time)
    time = explicit ? Math.min(time, t?.duration || time) : adjusted
    ++s.session
    // 按保存进度恢复暂停的解码器，首次播放复用会话，避免后台打开直播电台或视频。
    const prebuffer = options.startup && !t?.video && !isXmLive(t)
    s.deferred = !!t?.remote && !play && !prebuffer
    const same = key === s.current && (s.lines.length > 0 || !!s.lyricGraphic) && play
    Object.assign(s, {
      current: t ? key : '',
      lines: same ? s.lines : [],
      time,
      duration: (repeat && s.duration) || t?.duration || 0,
      playing: !!t && play,
      playbackErrorId: undefined,
      error: ''
    })
    if (same) {
      songLyrics.reopen(t)
      return
    }
    songLyrics.loadSongLyrics(t)
  }
  async function allowLive(id: string) {
    const plan = tools.sleep.plan
    if (!plan.remainingTracks || plan.waitingKey || !isXmLive(lib.data[id])) return true
    const { session } = s
    const en = s.prefs.language === 'en'
    bring()
    const answer = await ask({
      kind: 'warning',
      title: en ? 'Live streams do not count as tracks' : '直播不计曲数',
      description: en
        ? 'Use a 30-minute timer or cancel the timer to play this stream.'
        : '可改为 30 分钟倒计时，或取消定时再播放直播。',
      confirm: en ? 'Use 30 minutes' : '改用 30 分钟',
      alternate: en ? 'Cancel timer and play' : '取消定时并播放'
    })
    if (session !== s.session || plan !== tools.sleep.plan || !['confirm', 'alternate'].includes(answer))
      return false
    tools.sleep.command({
      type: 'playbackTools',
      session,
      action: 'sleep',
      value: answer === 'confirm' ? 30 : 0,
      sleep: { id: plan.sleepId, quitAfter: plan.quitAfter, fadeSeconds: plan.fadeSeconds }
    })
    refresh()
    return true
  }
  async function move(step = 1, auto = false, prepared = false, position = 0) {
    if (auto) lib.historyBook.finish('ended')
    cancelSkip()
    abortProbe()
    if (auto && tools.sleep.boundary()) {
      s.playing = false
      refresh()
      return
    }
    if (active(s)?.video && auto) return videos.ended()
    const key = order.peek(s.queue, s.current, s.prefs.mode, step, auto)
    if (!key) {
      if (auto || tools.sleep.plan.waitingKey) tools.sleep.end(auto ? 'empty' : 'skipped')
      if (auto && s.current && order.plan.retire === s.current) {
        s.queue = s.queue.filter((e) => e.key !== s.current)
        select('', false)
      }
      s.playing = false
      refresh()
      return
    }
    const target = s.queue.find((e) => e.key === key)
    if (target && tools.sleep.plan.remainingTracks && isXmLive(lib.data[target.id])) {
      if (auto) {
        tools.sleep.end('live')
        refresh()
        return
      }
      if (!(await allowLive(target.id)) || !s.queue.includes(target)) return
    }
    if (target && s.tracks[target.id]?.video && key !== s.current) {
      return advanceVideo(key, auto)
    }
    if (target && !s.tracks[target.id]?.video) discardVideo()
    const retiring = order.plan.retire === s.current && step > 0
    if (!(auto && s.prefs.mode === 101 && !order.plan.once && !retiring))
      order.accept(key, step, s.queue.length)
    if (retiring) {
      s.queue = s.queue.filter((e) => e.key !== s.current)
      if (key === s.current) {
        select('')
        refresh()
        return
      }
    }
    const takeNext = prepared ? source.takeNext(key, target?.id) : undefined
    const localStep = !auto && !!target && localAudio(lib.data[target.id])
    select(key, true, position, { prepared, auto, localStep, explicit: position > 0 })
    takeNext?.()
    refresh()
  }
  function toggle() {
    tools.sleep.dismiss()
    s.stopping = false
    abortProbe()
    cancelSkip()
    source.interrupt()
    if (!active(s)) {
      if (!s.queue.length) s.queue = entries(s.lists[0].ids)
      const first = order.peek(s.queue, '', s.prefs.mode)
      if (first) order.accept(first, 1, s.queue.length)
      select(first || '')
    } else if (s.deferred && !s.error) {
      // 首次播放保留已准备的歌词及用户手选录音。
      s.deferred = false
      s.playing = true
      s.pcmSession = undefined
      reopen()
    } else if (s.error || s.deferred) select(s.current, true, s.time)
    else s.playing = !s.playing
    if (!s.playing) source.pause()
    if (s.playing) checkPlaybackQuality()
    refresh()
  }
  function seekInSession(main: BrowserWindow, session: number, time: number) {
    if (session !== s.session || !Number.isFinite(time) || !(s.duration > 0)) return
    source.beforeSeek()
    if (s.stopping) {
      s.stopping = false
      refresh()
    }
    lib.listening.resetClock()
    s.time = Math.min(s.duration, Math.max(0, time))
    if (!provider.active) main.webContents.send('seek', { time: s.time, session })
    if (tools.sleep.plan.timer) refresh()
    return true
  }
  function recordListening(position: number, running = true) {
    if (!running || !s.playing || s.stopping || s.error || !s.prefs.historyLimit) lib.listening.resetClock()
    else if (lib.historyBook.tick(position)) lib.later()
  }
  function sync() {
    provider.sync()
    if (!s.playing || sharedOutput()) {
      sink.stop()
      s.outputInfo = ''
    }
  }
  function settings(
    qualityChanged: boolean,
    autoUpgrade: boolean,
    quality: Prefs['mvQuality'],
    disableSwitch: boolean
  ) {
    if (!s.prefs.skipFailed) cancelSkip()
    source.settings(qualityChanged, autoUpgrade, disableSwitch, provider.active)
    const inStream =
      active(s)?.source === 'BI' &&
      s.biliDelivery?.transport === 'DASH' &&
      dashTier(s.biliDelivery.available, s.prefs.mvQuality) != null
    if (quality !== s.prefs.mvQuality && active(s)?.video && active(s)?.source && !inStream) {
      select(s.current, s.playing, s.time)
      // 手动更改音质须重载已暂停视频以保留画面。
      s.deferred = false
    }
  }
  async function handle(c: Command, main: BrowserWindow) {
    switch (c.type) {
      case 'cancelProbe':
        abortProbe()
        return ''
      case 'closeVideo':
        abortProbe()
        finishVideo()
        return ''
      case 'previous':
        return (await move(-1)) || ''
      case 'next':
        return (await move()) || ''
      case 'switchSource':
        return switchSource(c)
      case 'stop': {
        if (!active(s) || active(s)?.video || s.stopping) return ''
        const token = s.session
        if (s.prefs.fadeStop && s.playing) {
          s.stopping = true
          source.interrupt()
          refresh()
          await new Promise((resolve) => setTimeout(resolve, s.prefs.stopFadeMs + 20))
          if (token !== s.session || !s.stopping || isExiting()) return ''
        }
        lib.historyBook.finish('stopped')
        select('')
        break
      }
      case 'toggle':
        toggle()
        return ''
      case 'select':
        {
          const item = s.queue.find((e) => e.key === c.id)
          if (!item) return ''
          if (
            tools.sleep.plan.remainingTracks &&
            isXmLive(lib.data[item.id]) &&
            (!(await allowLive(item.id)) || !s.queue.includes(item))
          )
            return ''
          if (s.tracks[item.id]?.video) {
            return (await advanceVideo(c.id, false, true)) || ''
          }
          discardVideo()
          order.choose(c.id)
          select(c.id, true, 0, { requested: true })
        }
        break
      case 'importReadings':
      case 'exportReadings':
      case 'saveReadings':
        return readingCommand(c, lib, main, refresh)
      case 'lyricGraphic':
        return c.session === s.session && c.revision === s.lyricGraphic ? lyricGraphic() : ''
      case 'lyricText':
        return c.session === s.session && s.lines.length ? lyricText() : ''
      case 'placeLyric':
        if (
          c.session !== s.session ||
          !active(s) ||
          !s.lines.length ||
          !placeCurrentLyric(s, refresh, c.revision, c.index, c.ms)
        )
          return ''
        songLyrics.pin()
        refresh()
        return 'ok'
      case 'seek': {
        // 正常播放时解码器 seeked 事件会立即更新所有读取方。额外发送完整状态会重建两棵歌词树，
        // 并可能早于解码器确认新位置。暂停窗口及外部播放器仍需状态快照。
        const clockOnly =
          s.playing &&
          s.startedSession === s.session &&
          !s.stopping &&
          !s.deferred &&
          !s.error &&
          !s.handoff &&
          !provider.active &&
          !active(s)?.video &&
          !tools.sleep.plan.timer &&
          s.prefs.output === 'browser' &&
          s.prefs.transition === 'normal'
        if (!seekInSession(main, c.session, c.time)) return ''
        if (!clockOnly) break
        lib.later('refresh')
        return ''
      }
      default:
        return '操作不可用'
    }
    refresh()
    return ''
  }
  function report(key: unknown, event: unknown, msg: unknown, position: unknown) {
    if (closed || isExiting() || key !== s.session || s.stopping || provider.active) return
    if (event === 'advance' || event === 'ended') {
      if (!s.playing || s.deferred || (event === 'advance' && tools.sleep.blocked)) return
      const incoming = preparedPosition(s, order, sharedOutput, event, msg, position)
      // 提前过渡必须有有效预备轨。自然结束时预备失败仍要正常推进队列。
      if (event === 'advance' && incoming === undefined) return
      completedEpisode()
      void move(1, true, incoming !== undefined, incoming)
    } else if (event === 'failed') {
      if (active(s)?.video) return videos.failed()
      recoverAudio(String(msg).slice(0, 140))
    } else if (event === 'started' && s.playing && !s.deferred) {
      playbackStarted()
    }
  }
  return {
    select,
    toggle,
    seekInSession,
    handle,
    report,
    picker: source.picker,
    settings,
    sync,
    recordListening,
    video,
    songLyrics,
    allowLive,
    cancelSkip,
    rememberMusic,
    discardVideo,
    interrupt() {
      cancelSkip()
      source.interrupt()
    },
    get external() {
      return provider.active
    },
    get replacement() {
      return source.replacement
    },
    recording: () => source.replacement ?? lib.data[active(s)?.id ?? ''],
    currentPrefs: source.currentPrefs,
    syncNext: source.syncNext,
    protocol: {
      get: source.get,
      prefs: source.prefs,
      quality: source.quality,
      watch: source.watch,
      prepareNext: source.prepareNext
    },
    detachRenderer() {
      abortProbe()
      source.cancel()
    },
    close() {
      closed = true
      provider.close()
      cancelSkip()
      abortProbe()
      source.close()
      songLyrics.cancel()
    }
  }
}
