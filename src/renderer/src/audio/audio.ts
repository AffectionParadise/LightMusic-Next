import { streamRecovery } from './streamRecovery'
import { attachSpectrum } from './spectrumBus'
import { spectrumFrameScheduler } from './spectrumFrameScheduler'
import { liveMixer } from './liveMixer'
import { isXmLive } from '../../../shared/ximalaya'
import { isPlaybackExcerpt } from '../../../shared/access'
import { api, role } from './windowBridge'
export { api, role }
import { bufferedAhead, seekBuffer } from './seekBuffer'
import { systemMedia } from './systemMedia'
import { watchRenderClock } from './renderRecovery'
import { conversionPool, pcmStartup } from './pcmStartup'
import { audioGraph, createAudioContext } from './audioGraph'
import { outputRoute } from './outputRoute'
import { attachOutputTiming } from './outputTiming'
import { nextTrackPreload } from './nextTrackPreload'
import { audioHandoff } from './audioHandoff'
import { autoMixArrival } from './autoMixArrival'
import { media, pictureSession, setMedia } from './mediaSession'
export { media, presentVideoFrames } from './mediaSession'
import { windowAudio } from './windowAudio'
import { engine } from './dsp'
import { sound } from '../../../shared/effects'
import {
  available,
  cancelProbe,
  endStream,
  liveStream,
  streamInfo,
  switchDash
} from './videoStream'
import { active, type State, type Clock } from '../../../shared/model'

if (!media) setMedia()

// 保持活动图和播放台。只保留最新工厂，等下次确实需要重新打开媒体时再使用。
const hot: { playback?: ReturnType<typeof windowAudio> } | undefined = import.meta.hot?.data
const playback = hot?.playback ?? windowAudio(startAudio)
if (import.meta.hot) {
  import.meta.hot.accept()
  playback.replace(startAudio)
  import.meta.hot.data.playback = playback
}

export function attachAudio(notify: (c: Clock) => void) {
  if (role !== 'main') return { dispose: api.onClock(notify), apply: undefined }
  return playback.attach(notify)
}

function startAudio(notify: (c: Clock) => void, initialState: State) {
  let disposed = false
  const ctx = createAudioContext(initialState)
  // 各播放台独立管理，每份 PCM 缓存只允许一个写入者。
  const jobs = conversionPool()
  const convert = async (id: string) => !(await api.send({ type: 'convert', id }))
  const handoff = audioHandoff(
    ctx,
    media,
    api,
    () => session,
    () => playing && !waitingOutput,
    pcmStartup(convert, jobs),
    (active) => dsp.protectMix(active)
  )
  const mixer = liveMixer(ctx, handoff.output, api, () => media)
  const graph = audioGraph(ctx, mixer.output, () => media)
  const { dsp, fade, analysis } = graph
  let queuedSeek = false
  let seekDeadline = 0
  let session = -1,
    pcmSession = -1,
    id = '',
    playing = false,
    allowConversion = true,
    last = -1000,
    started = false,
    isVideo = false,
    desired = 0
  let waitingOutput = false
  const output = outputRoute(api, ctx, fade, dsp.ready, () => playing ? pcmSession : undefined)
  const report = (event: 'failed' | 'started' | 'ended', msg?: string) => {
    engine.record(event)
    return api.report(session, event, msg)
  }
  let expectedDuration = 0, excerpt = false, live = false, network = false
  const recovery = streamRecovery({
    current: () => media,
    started: () => started,
    waitingOutput: () => waitingOutput,
    rememberPosition() {
      if (!queuedSeek) desired = live ? 0 : media.currentTime || desired
    },
    position: () => desired,
    play: () => void play(),
    fail: message => report('failed', message)
  }, engine)
  const { monitor, retryStream } = recovery
  const system = systemMedia(api,()=>media)
  let practice:State['tools']
  let clockFloor = 0
  function wrapLoop(){
    if(!practice||practice.a==null||practice.b==null||!playing||media.seeking||media.currentTime<practice.b-.012)return false
    clockFloor=0
    desired=practice.a
    dsp.flush()
    media.currentTime=desired
    if(media.paused)void play()
    return true
  }
  const preload = nextTrackPreload(handoff, () => media, () => engine.buffered)
  const arrival = autoMixArrival(handoff.output)
  let firLag = 0
  let nativeOutput = false
  const graphDelay = () => firLag + engine.lookahead
  const detachTiming = attachOutputTiming(ctx, graphDelay, () => nativeOutput, mixer.output)
  const mediaTime = () => Math.max(0, clockFloor, media.currentTime - (media.paused ? 0 : graphDelay() * media.playbackRate))
  const releaseSpectrum = attachSpectrum(
    analysis,
    token => token === session && playing && !media.paused && !media.seeking && media.readyState >= 2,
    () => queuedSeek || engine.waiting || waitingOutput || media.readyState < 3 ? undefined : mediaTime()
  )
  function tick() {
    if (!id || excerpt || media.readyState < 1 || queuedSeek) return
    if(wrapLoop())return
    system.clock()
    graph.tick(media, playing, practice, isVideo)
    engine.buffered = seekBuffer.sample(media)
    if (preload.current) preload.scheduleBoundary()
    const { bins, peak } = graph.sample((media.paused && performance.now() - last > 330) || media.seeking)
    const c: Clock = {
      session,
      time: mediaTime(),
      duration: !live && Number.isFinite(media.duration) ? media.duration : 0,
      live: live || liveStream(media),
      buffering: engine.waiting || media.readyState < 2,
      bins,
      sampleRate: ctx.sampleRate,
      peak
    }
    if (playing && !waitingOutput && !media.paused && !media.seeking && !c.buffering) arrival.ready()
    if (playing && !media.paused && !media.seeking && !c.buffering && bins.length)
      spectrumFrameScheduler.publishClock(c, performance.now())
    notify(c)
    api.clock(c)
  }
  function applyQueuedSeek() {
    if (!media.readyState || media.error) return
    queuedSeek = false
    media.currentTime = desired
  }
  const timer = setInterval(() => {
    // 旧请求卡住时不能一直等它的 seeked，沿用现有时钟提交最后一次定位。
    if (queuedSeek && performance.now() >= seekDeadline) applyQueuedSeek()
    if (!queuedSeek && (!media.paused || performance.now() - last < 450)) tick()
    // 暂停或连续跳转时不推进播放时钟，但仍显示刚到达的目标区间。
    else if (network && media.seeking && media.readyState >= 1) seekBuffer.sample(media)
  }, 40)
  const pcm = pcmStartup(convert, jobs)
  function rejectExcerpt() {
    if (!isPlaybackExcerpt(expectedDuration, media.duration)) return false
    if (playing && !excerpt) {
      excerpt = true
      recovery.stopMonitor()
      media.pause()
      report('failed', '来源未提供完整音频')
    }
    return true
  }
  const play = async () => {
    const token = session
    try {
      if (!isVideo || ctx.state !== 'running') await ctx.resume()
      if (token !== session || pcm.busy() || !playing || waitingOutput) return
      if (media.readyState >= 1 && rejectExcerpt()) return
      // 暂停项在首次播放前可能预载失败。
      if (media.error && !network) return void handleMediaError()
      await media.play()
    } catch (e) {
      if (token === session && playing && !media.error && (e as Error).name !== 'AbortError' && !(live && retryStream()))
        report('failed', '无法播放当前媒体')
    }
  }
  // 移除或遮挡 MV 可能导致 Chromium 暂停，隐藏的画中画源即使已连接也可能停在可播事件。
  let pictureRetry = -1
  let pictureCheck = 0
  function resumeDetached() {
    if (!playing || waitingOutput || !media.paused || media.readyState < 3 || media.error || media.ended || !id) return
    if (isVideo && pictureSession?.session === session) {
      if (pictureRetry === outputEpoch || media.seeking || graph.stopping) return
      pictureRetry = outputEpoch
    } else if (media.isConnected || started && !isVideo) return
    void play()
  }
  function unbindPlayback() {
    media.onprogress =
      media.onwaiting =
      media.onplaying =
      media.oncanplay =
      media.onpause =
      media.onended =
      media.onseeked =
      media.onloadedmetadata =
      media.onerror =
        null
  }
  function bindPlayback() {
    media.onprogress = () => {
      if (network && playing && !started && !recovery.reconnecting && !media.error && media.readyState < 3)
        monitor()
    }
    media.onwaiting = () => {
      engine.record('waiting')
      engine.waiting = true
      monitor()
    }
    media.onplaying = () => {
      if (rejectExcerpt()) return
      recovery.onPlaying()
      if (playing && !started) {
        started = true
        report('started')
      }
    }
    media.onpause = () => {
      last = performance.now()
      resumeDetached()
    }
    media.oncanplay = resumeDetached
    media.onended = () => {
      if (playing && media.ended) {
        if (rejectExcerpt()) return
        if (live && retryStream()) return
        if(wrapLoop())return
        if(practice?.stopAt!=null){tick();return}
        if (preload.current) engine.lastTransition = handoff.reason()
        report('ended', preload.current ? handoff.finish() : undefined)
      }
    }
    media.onseeked = () => {
      if (queuedSeek && !media.seeking) return applyQueuedSeek()
      last = performance.now()
      tick()
    }
    media.onloadedmetadata = () => {
      queuedSeek = false
      if (rejectExcerpt()) return
      if (desired > 0 && Number.isFinite(media.duration))
        media.currentTime = Math.min(desired, media.duration)
      tick()
    }
    media.onerror = handleMediaError
  }
  async function handleMediaError() {
    if (!playing || !id || !media.error || pcm.busy()) return
    if (live && retryStream()) return
    if (network && !pcm.reading() && media.error.code === 2 && (recovery.reconnecting || retryStream())) return
    if (allowConversion && /^[a-f0-9]{64}$/.test(id)) {
      const token = session
      const element = media
      const result = await pcm.open(id, token, started)
      if (!result || token !== session || element !== media) return
      if (result === 'conversion-error' || result === 'read-error') {
        if (playing) report('failed', result === 'conversion-error' ? '音频转码失败' : '转码后的音频无法读取')
        return
      }
      element.src = result
      // 设备就绪前清除失败的解码器，防止重播旧地址。
      element.load()
      if (playing && !waitingOutput) void play()
      return
    }
    report('failed', '无法播放，请检查文件或音源可用性')
  }
  bindPlayback()
  let committed: string | undefined
  let outputEpoch = 0
  const stopRenderWatch = watchRenderClock(
    ctx,
    () =>
      playing && id && !waitingOutput && !graph.stopping && !media.ended && !media.error
        ? { session, route: output.version, media, started, epoch: outputEpoch }
        : null,
    () => void play(),
    output.recover
  )
  function apply(s: State) {
    mixer.update(s)
    system.update(s)
    // 主进程掌管时钟时暂停浏览器解码器。
    if (s.mePlayback) s = { ...s, playing: false, deferred: true }
    practice=s.tools
    const p = s.prefs,
      token = s.session
    pcmSession = s.pcmSession ?? token
    allowConversion = p.transcodeFallback
    const changed = token !== session || committed !== s.handoff
    const track = active(s)
    const advance = preload.current
    const local = preload.takeLocal(s, track, session, changed)
    const promoted =
      changed && s.playing && s.transitionFrom === session
        ? handoff.promote(session, s.current, p, advance?.seconds ?? p.crossfadeSeconds, advance?.covers)
        : local
    if (changed && s.transitionFrom === session)
      engine.lastTransition = !promoted ? 'stale' : media.ended ? 'buffer' : handoff.outcome()
    if (changed && !promoted) {
      handoff.stopOverlap()
      handoff.clearPrepared()
    }
    const next = promoted || (changed && s.playing ? handoff.commit(s.handoff) : undefined)
    // 同一首歌可能在队列中出现多次。交接比较队列项的键，媒体地址继续使用曲目 ID。
    committed = s.handoff
    output.update(s)
    const native = p.output !== 'browser' && !s.outputFallback && !s.mePlayback
    nativeOutput = native
    const resume = waitingOutput && (!!s.outputInfo || !native)
    waitingOutput = native && s.playing && !s.outputInfo
    if (waitingOutput) {
      handoff.stopOverlap()
      media.pause()
      void ctx.resume()
    }
    const wasPlaying = playing
    const start = s.playing && (!playing || resume)
    playing = s.playing
    if (changed || start || !playing) outputEpoch++
    const fx = p.effectsOn ? p : sound
    const dash = track?.source === 'BI' && track.format === 'MV' && track.video && !s.actualSource
    const hls = !s.actualSource && (track?.format === 'M3U8' || !!dash || (track?.source === 'ME' && !track.video))
    if (!changed && dash && s.biliDelivery?.transport === 'DASH') switchDash(media, p.mvQuality)
    isVideo = !!track?.video
    // 已缓冲的暂停源可能不再触发可播事件，画中画会话挂接后补查一次。
    if (changed || start || !playing) {
      clearTimeout(pictureCheck)
      if (isVideo && playing) {
        const epoch = outputEpoch
        pictureCheck = window.setTimeout(() => {
          if (pictureSession?.session === token && outputEpoch === epoch) resumeDetached()
        }, 400)
      }
    }
    network = !!track?.source
    live = isXmLive(track)
    expectedDuration = network && !isVideo && !live ? s.actualRecording?.duration || track.duration : 0
    if (changed || start) excerpt = false
    const mixing = preload.update(s, track, { live, changed, next: !!next, tape: fx.tape, waitingOutput })
    arrival.update(s, session, changed, mixing, handoff.hasMixCue(), advance)
    const resetEffects = changed && (!next || !!local)
    graph.setFade(isVideo || mixing ? 0 : p.fade / 1000, resetEffects, s.time)
    recovery.update(s, changed, network, live)
    dsp.configure(p, track, resetEffects, practice?.notes, playing && !s.stopping)
    localStorage.setItem('rate', String(p.autoRate ? 0 : p.rate))
    if (changed) {
      if (!next) endStream(media)
      clockFloor = 0
      if (next) {
        // 交接先公布未补偿延迟的媒体时间。效果链追赶期间不能上报更早的时间。
        clockFloor = promoted ? s.time : Math.max(media.currentTime, s.time)
        unbindPlayback()
        setMedia(next)
        bindPlayback()
      } else media.pause()
      session = token
      queuedSeek = false
      id = s.deferred ? '' : track?.id || ''
      started = false
      pcm.reset(!!next && next.src.startsWith('light://pcm/' + id + '?'))
      desired = live ? 0 : s.time
      if (next) {
        started = !promoted || handoff.blending()
        if (handoff.blending()) report('started')
        if (promoted && media.readyState < 3) monitor(true)
        engine.waiting = false
        tick()
      } else if (id && hls) {
        recovery.open(id, p)
      } else if (id) {
        media.src = 'light://media/' + id + '?session=' + session
        media.load()
      } else {
        media.removeAttribute('src')
        media.load()
      }
      seekBuffer.bind(session, id ? media : undefined)
    }
    const reopen = !changed && recovery.resume(start)
    const target = native ? 'native' : s.deviceMissing || s.outputFallback ? '' : p.device
    output.select(target, (changed && !next) || start || !playing)
    graph.updatePause(s, { changed, start, wasPlaying, native, video: isVideo })
    if (playing && !next && (start || changed)) recovery.prepareStart(!changed && !reopen, outputEpoch)
    media.defaultPlaybackRate = practice?.notes.speed || (track?.video ? p.videoSpeed : p.speed)
    if (!handoff.blending()) media.playbackRate = media.defaultPlaybackRate
    graph.updateTimerGain(media, playing, practice, isVideo)
    firLag = fx.fir ? fx.firLatency / ctx.sampleRate : 0
    if (!handoff.blending()) media.preservesPitch = !fx.tape
    graph.updateFilters(p, fx, isVideo)
    if (playing && !reopen && (!next || promoted) && (changed || start) && !(changed && hls && !promoted)) void play()
    preload.primeLocal(s, changed, hls)
  }
  const probeOff = api.onProbe(({ id, track }) => {
    if (!track) {
      cancelProbe()
      return
    }
    void available(track, id)
      .catch(() => false)
      .then((ok) => { if (!disposed) api.probed(id, ok) })
  })
  const offClock = api.onClock((c) => {
    if (c.session !== session) return
    system.clock(c)
    notify(c)
  })
  const stop = api.onSeek((c) => {
    if (c.session === session) {
      arrival.clear()
      outputEpoch++
      handoff.stopOverlap()
      graph.finishPendingPause()
      dsp.flush()
      clockFloor = 0
      mixer.reset()
      desired = c.time
      // Chromium 并发取消未到达的 Range 请求时可能继续读取旧位置。
      // 未完成的网络定位只保留最后一个目标，已缓存的位置仍即时响应。
      queuedSeek = network && !live && media.seeking && media.readyState >= 1 &&
        !streamInfo(media) && !pcm.busy() && !bufferedAhead(media.buffered, desired)
      if (queuedSeek) seekDeadline = performance.now() + 500
      else if (media.readyState >= 1) media.currentTime = desired
      if (network && !live && (queuedSeek || media.paused || !media.readyState)) {
        // 只预览最新位置，不把尚未解码的时长上报为实际播放。
        notify({
          session, time: desired, duration: Number.isFinite(media.duration) ? media.duration : 0,
          buffering: queuedSeek || media.readyState < 2, bins: [], peak: 0
        })
      }
    }
  })
  function dispose() {
    if (disposed) return
    disposed = true
    playing = false
    session = -1
    arrival.clear()
    unbindPlayback()
    recovery.close()
    seekBuffer.bind(-1)
    media.pause()
    endStream(media)
    if (media.hasAttribute('src')) {
      media.removeAttribute('src')
      media.load()
    }
    offClock()
    output.dispose()
    probeOff()
    mixer.close()
    handoff.close()
    cancelProbe()
    system.dispose()
    stop()
    preload.close()
    clearTimeout(pictureCheck)
    clearInterval(timer)
    detachTiming()
    pcm.reset()
    stopRenderWatch()
    graph.close()
    releaseSpectrum()
    void ctx.close()
    // 关闭 AudioContext 也不会解除元素与源节点的一对一绑定。真正重建时只能使用新元素。
    setMedia()
  }
  function canReplace(s: State) {
    // 同一次播放的暂停、跳转和设备重连都沿用原图。不要拆掉下一台即将使用的预载或混音。
    if (!s.current) return true
    // 连播时原生端点仍可能等待新令牌的首块 PCM。重开 Web Audio 会短暂竞争默认设备。
    if (nativeOutput && playing && s.playing && s.prefs.output !== 'browser') return false
    if (s.session === session || s.handoff || s.transitionFrom != null || handoff.blending()) return false
    return !pictureSession && !handoff.preparedFor(s.current)
  }
  return { apply, dispose, canReplace }
}
