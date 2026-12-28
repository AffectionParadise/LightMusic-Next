import type { Prefs } from '../../shared/model'
import type { SongLyrics } from './songLyrics'
import { createVideoProbe } from './videoProbe'
import { createRenditions } from './renditions'
import { dashTier } from '../../shared/bili'
import { privateMode } from '../../shared/playHistory'
import { ask } from '../decision'
import { isXmLive } from '../../shared/ximalaya'
import type { BrowserWindow } from 'electron'
import type { FoliaScanController } from './foliaScan'
import type { PlaybackTools } from './playbackTools'
import { active, type Command } from '../../shared/model'
import { Failures } from '../../core/failures'
import { lyricText, lyricGraphic, placeCurrentLyric } from '../work'
import type { Output } from '../../services/media/wasapi'
import { releaseStreams } from '../../services/media/hls'
import { MePlayer } from './mePlayer'
import { entries, isSingleRepeat } from '../../core/queue'
import { repeatFadeOffset } from '../../core/repeatFade'
import type { QueueEdits, QueueSnapshot } from '../../core/queueEdits'
import type { Library } from '../library/library'
import { sourceManifest } from '../../shared/sources'
import type { AutoMix } from './autoMix'
import { resetTrackEffects } from '../../shared/effects'
import type { StyleDirector } from './styleDirector'
import { readingCommand } from '../preferences/readingCommands'

export type PlaybackSession = ReturnType<typeof createPlaybackSession>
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
  const failures = new Failures()
  let mePlayer: MePlayer | undefined
  function closeMePlayer() {
    mePlayer?.close()
    mePlayer = undefined
    s.mePlayback = undefined
  }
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
  const video = createVideoProbe(s, mainWindow)
  const { abortProbe, prepareVideo, unavailableVideo } = video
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
    startMePlayback,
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
  function rememberMusic(playing = s.playing) {
    if (active(s) && !active(s).video) interrupted = { ...queueEdits.snapshot(s), playing }
  }
  function playbackFailure(reason: string) {
    if (failureTimer) return
    queueEdits.failure(s.current, true)
    lib.historyBook.finish('failed')
    const session = s.session
    s.playing = false
    const t = active(s)
    const skip =
      !tools.sleep.plan.waitingKey &&
      s.prefs.skipFailed &&
      s.queue.length >= 2 &&
      ![100, 101].includes(s.prefs.mode)
    if (!skip) tools.sleep.end('failed')
    fail(reason, t?.source && sourceManifest(t.source)?.group === 'program' ? t.id : undefined)
    if (!skip) return
    failureTimer = setTimeout(() => {
      failureTimer = undefined
      if (s.session !== session || !s.error || s.playing || !s.prefs.skipFailed || video.pending) return
      const next = failures.next(s.queue, s.current, s.prefs.mode, order, s.prefs.skipLimit)
      if (
        !next ||
        (tools.sleep.plan.remainingTracks &&
          isXmLive(lib.data[s.queue.find((e) => e.key === next)?.id ?? '']))
      ) {
        if (tools.sleep.end(next ? 'live' : 'failed')) refresh()
        return
      }
      const item = s.queue.find((e) => e.key === next)
      if (item && s.tracks[item.id]?.video) {
        void advanceVideo(next, true)
        return
      }
      select(next, true, 0, { afterFailure: true })
      refresh()
    }, 2000)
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
  function startMePlayback() {
    const track = lib.data[active(s)?.id ?? '']
    const id = String(track?.remote?.id ?? '')
    if (
      (track?.source !== 'ME' && track?.source !== 'XM') ||
      track.path ||
      track.video ||
      !/^[1-9]\d{0,19}$/.test(id)
    )
      return false
    const provider = track.source
    clearPlaybackSource()
    // 停用失败的媒体解码器，其延迟错误与时钟不得推进队列或覆盖来源进度。
    const token = reopen()
    s.mePlayback = 'loading'
    s.outputInfo = ''
    s.pcmSession = undefined
    sink.stop()
    function finish(failed: boolean) {
      if (token !== s.session || isExiting()) return
      closeMePlayer()
      if (failed) {
        playbackFailure(
          provider === 'XM'
            ? s.prefs.language === 'en'
              ? 'Unable to start the Ximalaya player. Try the source page.'
              : '喜马拉雅官网播放未能启动，请在原站检查该声音或重试'
            : s.prefs.language === 'en'
              ? 'Missevan playback unavailable. Check access on the source page.'
              : '猫耳授权播放不可用，请到原站核对收听权限或重试'
        )
        return
      }
      completedEpisode()
      s.deferred = true
      s.time = 0
      // 播完即停会保留队列条目和会话，需防止渲染端末次时钟覆盖状态重置的位置。
      broadcast('clock', { session: token, time: 0, duration: s.duration, bins: [], peak: 0 })
      move(1, true)
    }
    try {
      mePlayer = new MePlayer(
        token,
        id,
        dir,
        {
          finish,
          clock(time, duration, running) {
            if (token !== s.session || !mePlayer || isExiting()) return
            s.duration = duration
            const { a, b } = s.tools || {}
            if (s.playing && a != null && b != null && time >= b) {
              time = a
              s.time = a
              mePlayer.sync(s)
            }
            s.time = time
            if (running && s.playing && s.mePlayback === 'loading') {
              s.mePlayback = 'ready'
              playbackStarted()
            }
            recordListening(time, running)
            if (!tools.tick()) broadcast('clock', { session: token, time, duration, bins: [], peak: 0 })
          }
        },
        provider,
        provider === 'XM' ? track.duration : 0
      )
      refresh()
    } catch {
      finish(true)
    }
    return true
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
    } = {}
  ) {
    const { afterFailure, prepared, explicit, requested } = options
    play = tools.sleep.select(key, play, !!requested)
    if (key !== s.current) lib.historyBook.finish('changed')
    order.loading(key)
    if (mePlayer) closeMePlayer()
    s.stopping = false
    // 已接管的解码器正在向同一混音器供流，重叠结束前保持原生进程、工作线程令牌及两份 HLS 清单有效。
    if (prepared) {
      s.pcmSession ??= s.session
      releaseStreams(new Set([active(s)?.id ?? '', s.next ?? '']))
    } else {
      s.pcmSession = undefined
      sink.stop()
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
    for (const item of list.slice(0, max)) {
      const ok = await prepareVideo(item.id)
      if (ok === undefined || session !== s.session || !s.queue.some((e) => e.key === item.key)) return
      if (!ok) continue
      // 失败的音频项请求视频回退时可能已暂停，仅在探测期间播放停止才丢弃。
      if (auto && !s.playing && (!s.error || s.tools?.sleepResult)) return
      rememberMusic(!auto && s.playing)
      select(item.key, true, 0, { requested })
      order.reset(item.key)
      refresh()
      return
    }
    if (!auto) return unavailableVideo()
    tools.sleep.end('failed')
    s.playing = false
    fail(s.prefs.language === 'en' ? 'No playable video found' : '没有可继续播放的视频')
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
    if (active(s)?.video && auto) {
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
      tools.sleep.end('empty')
      s.playing = false
      refresh()
      return
    }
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
    if (target && !s.tracks[target.id]?.video) interrupted = undefined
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
    select(key, true, position, { prepared, explicit: position > 0 })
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
    if (!mePlayer) main.webContents.send('seek', { time: s.time, session })
    if (tools.sleep.plan.timer) refresh()
    return true
  }
  function recordListening(position: number, running = true) {
    if (!running || !s.playing || s.stopping || s.error || !s.prefs.historyLimit) lib.listening.resetClock()
    else if (lib.historyBook.tick(position)) lib.later()
  }
  function sync() {
    if (mePlayer && mePlayer.token !== s.session) closeMePlayer()
    mePlayer?.sync(s)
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
    source.settings(qualityChanged, autoUpgrade, disableSwitch, !!mePlayer)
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
          interrupted = undefined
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
          !mePlayer &&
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
    if (key !== s.session || s.stopping || mePlayer) return
    if (event === 'advance') {
      if (tools.sleep.blocked) return
      // 跳转、手选或重排后不得继续使用过期的随机条目。
      const current = active(s)
      const smart =
        s.prefs.transition === 'automix' && s.autoMix?.key === msg && s.autoMix?.session === key
          ? s.autoMix?.plan
          : undefined
      const overlap = ['automix', 'crossfade'].includes(s.prefs.transition)
        ? s.prefs.crossfadeSeconds * s.prefs.speed
        : 0
      if (
        s.playing &&
        !s.deferred &&
        current &&
        !current.video &&
        (sharedOutput() || !!s.outputInfo) &&
        s.prefs.transition !== 'normal' &&
        typeof msg === 'string' &&
        s.nextKey === msg &&
        order.peek(s.queue, s.current, s.prefs.mode, 1, true) === msg &&
        s.duration > 0 &&
        s.duration - s.time <=
          Math.max(
            overlap + repeatFadeOffset(s),
            smart ? s.duration - smart.exit - smart.seconds * 0.5 : 0
          ) +
            0.6
      ) {
        const incoming =
          smart &&
          typeof position === 'number' &&
          Number.isFinite(position) &&
          position >= smart.entry &&
          position <= smart.entry + smart.seconds * smart.rate + 0.4
            ? position
            : 0
        completedEpisode()
        move(1, true, true, incoming)
      }
    } else if (event === 'ended') {
      if (!s.playing || s.deferred) return
      completedEpisode()
      const prepared =
        typeof msg === 'string' &&
        s.playing &&
        !active(s)?.video &&
        (s.prefs.transition !== 'normal' || (s.prefs.preload && !!s.next)) &&
        s.nextKey === msg &&
        order.peek(s.queue, s.current, s.prefs.mode, 1, true) === msg
      move(1, true, prepared)
    } else if (event === 'failed') {
      if (tools.sleep.plan.waitingKey && active(s)?.video) {
        tools.sleep.end('failed')
        fail(s.prefs.language === 'en' ? 'Track unavailable' : '当前曲目播放失败')
        return
      }
      if (active(s)?.video) {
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
        tools.sleep.end('failed')
        s.playing = false
        fail('视频当前无法播放，请检查格式或可用画质')
        return
      }
      recoverAudio(String(msg).slice(0, 140))
    } else if (event === 'started') {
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
    discardVideo() {
      interrupted = undefined
    },
    interrupt() {
      cancelSkip()
      source.interrupt()
    },
    get external() {
      return !!mePlayer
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
      closeMePlayer()
      cancelSkip()
      abortProbe()
      source.close()
      songLyrics.cancel()
    }
  }
}
