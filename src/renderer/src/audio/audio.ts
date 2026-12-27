import { liveMixer } from './liveMixer'
import { isXmLive } from '../../../shared/ximalaya'
import { isPlaybackExcerpt } from '../../../shared/access'
import { blocksTransition, secondsToEnd, sleepFade } from '../../../core/sleepClock'
import { playbackBridge } from './playbackBridge'
import { systemMedia } from './systemMedia'
import { watchRenderClock } from './renderRecovery'
import { pcmStartup } from './pcmStartup'
import { deviceRoute } from './deviceRoute'
import { isSingleRepeat } from '../../../core/queue'
import { repeatFadeOffset } from '../../../core/repeatFade'
import { mixPlan } from '../../../core/playbackControl'
import { audioHandoff } from './audioHandoff'
import { setupSound, engine } from './dsp'
import { glide, onProcessorFailure, stereoInput } from './mixing'
import { sound } from '../../../shared/effects'
import { available, cancelProbe, attachStream, endStream, liveStream, streamInfo, switchDash } from '../features/video/movie'
import { active, frequencies, type State, type Bridge, type Clock } from '../../../shared/model'
declare global {
  interface Window {
    light: Bridge
  }
}
export const role = location.hash.slice(1) || 'main'
export const api = ['main', 'mini', 'desktop'].includes(role) && typeof window.light?.onQueueUpdate === 'function'
  ? playbackBridge(window.light)
  : window.light
export let media = document.createElement('video')
media.crossOrigin = 'anonymous'
media.preload = 'auto'
media.playsInline = true

// A portal can be presenting frames while Chromium considers the source
// element hidden. Associate it with the current decoder session only.
let pictureSession: number | undefined
export function presentVideoFrames(session: number) {
  pictureSession = session
  return () => { if (pictureSession === session) pictureSession = undefined }
}

// Tap the post-effects signal only while a spectrum is visible. Reading the
// clock's analyser on every refresh would change its smoothing and peak reports.
let spectrumBus: { source: AnalyserNode; ready: (token: number) => boolean } | undefined
export function previewContext() {
  const ctx = spectrumBus?.source.context
  return ctx instanceof AudioContext ? ctx : undefined
}
export function connectSpectrum(token: number) {
  if (!spectrumBus) return
  const { source, ready } = spectrumBus
  const rate = source.context.sampleRate
  const node = source.context.createAnalyser()
  node.fftSize = rate > 96000 ? 8192 : rate > 48000 ? 4096 : 2048
  node.smoothingTimeConstant = 0
  node.maxDecibels = -16
  node.minDecibels = -80
  const bins = new Uint8Array(node.frequencyBinCount)
  source.connect(node)
  return {
    rate,
    fftSize: node.fftSize,
    read() {
      if (!ready(token)) return
      node.getByteFrequencyData(bins)
      return bins
    },
    close: () => source.disconnect(node)
  }
}

export function attachAudio(notify: (c: Clock) => void) {
  if (role !== 'main') return api.onClock(notify)
  const initial = Number(localStorage.getItem('rate'))
  let ctx: AudioContext
  try {
    ctx = new AudioContext({
      // A silent Web Audio sink clocks the WASAPI worklet. The default
      // 10 ms callback can fall behind when Windows coalesces timer wakes.
      latencyHint: navigator.userAgent.includes('Windows') ? 'playback' : 'interactive',
      ...([44100, 48000, 88200, 96000, 192000].includes(initial) ? { sampleRate: initial } : {})
    })
  } catch {
    ctx = new AudioContext()
  }
  // Separate deck lifetimes, one writer per PCM cache file.
  const jobs = new Map<string, Promise<boolean>>()
  const convert = async (id: string) => !(await api.send({ type: 'convert', id }))
  const handoff = audioHandoff(
      ctx,
      media,
      api,
      () => session,
      () => playing && !waitingOutput,
      pcmStartup(convert, jobs),
      (active) => dsp.protectMix(active)
    ),
    eq = frequencies.map((freq) => {
      const b = ctx.createBiquadFilter()
      b.type = 'peaking'
      b.frequency.value = freq
      b.Q.value = 1.4
      return b
    })
  const low = ctx.createBiquadFilter(),
    high = ctx.createBiquadFilter()
  high.type = 'highpass'
  low.type = 'lowpass'
  const pan = ctx.createStereoPanner(),
    analysis = ctx.createAnalyser(),
    amp = ctx.createGain(),
    comp = ctx.createDynamicsCompressor()
  low.Q.value = high.Q.value = -3.0103
  analysis.fftSize = 1024
  analysis.smoothingTimeConstant = 0.65
  const dsp = setupSound(ctx, pan, comp, analysis)
  const fade = ctx.createGain()
  const mixer = liveMixer(ctx, handoff.output, api, () => media)
  let prev: AudioNode = mixer.output
  for (const node of [...eq, ...dsp.filters, low, high]) {
    prev.connect(node)
    prev = node
  }
  const balance = stereoInput(ctx, high, pan)
  pan.connect(comp)
  analysis.connect(amp)
  const pauseGain = ctx.createGain()
  const sleepGain = ctx.createGain()
  amp.connect(sleepGain).connect(pauseGain)
  let timerGain = 1
  function updateTimerGain() {
    const gain = playing && practice?.fadeSeconds && !isVideo && !(practice.finishTrack && practice.b != null)
      ? sleepFade(practice, secondsToEnd(media.duration, media.currentTime, media.playbackRate))
      : 1
    if (gain === timerGain) return
    sleepGain.gain.setTargetAtTime(gain, ctx.currentTime, gain > timerGain ? 0.08 : 0.025)
    timerGain = gain
  }
  pauseGain.connect(fade)
  let pauseTimer = 0
  function finishPause() {
    clearTimeout(pauseTimer)
    pauseTimer = 0
    media.pause()
  }
  fade.connect(ctx.destination)
  const samples = new Uint8Array(512)
  let session = -1,
    pcmSession = -1,
    id = '',
    playing = false,
    allowConversion = true,
    last = -1000,
    started = false,
    isVideo = false,
    desired = 0,
    device = ''
  let tap: AudioWorkletNode | undefined,
    route = 0,
    waitingOutput = false
  spectrumBus = {
    source: analysis,
    ready: (token) =>
      token === session && playing && !media.paused && !media.seeking && media.readyState >= 2
  }
  const outputs = deviceRoute(api)
  const routeTo = async (target: string) => {
    const key = ++route
    device = target
    outputs.changing()
    tap?.port.postMessage(-1)
    try {
      const output = ctx as AudioContext & { setSinkId: (s: string | { type: 'none' }) => Promise<void> }
      if (target === 'native') {
        if (![44100, 48000, 88200, 96000, 192000].includes(ctx.sampleRate)) throw Error()
        await dsp.ready
        if (key !== route) return
        if (!tap) {
          tap = new AudioWorkletNode(ctx, 'light-tap', {
            channelCount: 2,
            channelCountMode: 'explicit',
            outputChannelCount: [2]
          })
          fade.connect(tap)
          tap.connect(ctx.destination)
          tap.port.onmessage = ({ data }) => {
            if (playing && device === 'native' && data.token === pcmSession)
              api.pcm(pcmSession, ctx.sampleRate, data.bytes)
          }
          onProcessorFailure(tap, () => {
            console.error('PCM processing failed')
            tap?.disconnect()
            if (tap) fade.disconnect(tap)
            tap = undefined
            if (device === 'native') outputs.failed(true)
          })
        }
        fade.disconnect(ctx.destination)
        if ('setSinkId' in ctx) await output.setSinkId({ type: 'none' }).catch(() => {})

        if (route === key) tap.port.postMessage(playing ? pcmSession : -1)
      } else {
        fade.connect(ctx.destination)
        if ('setSinkId' in ctx) await output.setSinkId(target)
        else if (target) throw Error('Output routing unavailable')
        if (key === route) outputs.connected(target)
      }
    } catch (e) {
      console.error('Output failed', e instanceof Error ? e.name : 'invalid')
      if (key === route && target) outputs.failed(target === 'native')
    }
  }
  const report = (event: 'failed' | 'started' | 'ended', msg?: string) => {
    engine.record(event)
    return api.report(session, event, msg)
  }
  let retry = 0,
    expectedDuration = 0,
    excerpt = false,
    cap = 2,
    fadeDuration = 0,
    live = false,
    network = false
  let reconnect = 0,
    stall = 0,
    startupUntil = 0,
    timeout = 15000
  // Live playlists slide out of the server window during an outage. Once
  // HLS tears down its MediaSource we need a new manifest at the live edge.
  let openLive: (() => void) | undefined
  let retryManifest: (() => void) | undefined
  function resumeLive() {
    if (!live || !playing || !reconnect || !openLive) return
    clearTimeout(reconnect)
    reconnect = 0
    openLive()
  }
  window.addEventListener('online', resumeLive)
  function retryStream() {
    if (live && playing && openLive && cap > 0) {
      if (reconnect) return true
      clearTimeout(stall)
      engine.waiting = true
      engine.record('retry')
      engine.attempt = ++retry
      reconnect = window.setTimeout(resumeLive, Math.min(8000, 800 * 2 ** Math.min(4, retry - 1)))
      return true
    }
    if (!network || !playing || retry >= cap || reconnect) return false
    const token = session
    engine.record('retry')
    engine.attempt = ++retry
    desired = live ? 0 : media.currentTime || desired
    clearTimeout(stall)
    reconnect = window.setTimeout(() => {
      reconnect = 0
      if (token !== session || !playing) return
      const loader = streamInfo(media)
      // load() would detach the MediaSource and invalidate its blob URL.
      if (loader) {
        loader.stopLoad()
        loader.startLoad(live ? -1 : desired)
      } else media.load()
      monitor(true)
      void play()
    }, retry * 600)
    return true
  }
  function monitor(startup = false) {
    // A large ID3 block can take longer than one idle interval to stream.
    // Bound the extension even when a server drip-feeds undecodable data.
    if (startup) startupUntil = performance.now() + Math.min(timeout * 4, 120000)
    clearTimeout(stall)
    if (network && playing && !reconnect)
      stall = window.setTimeout(() => {
        if (playing && media.readyState < 3 && !media.ended && !retryStream())
          report('failed', '媒体缓冲超时')
      }, started ? timeout : Math.min(timeout, Math.max(0, startupUntil - performance.now())))
  }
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
  let advance:
    | {
        key: string
        id: string
        mode: string
        seconds: number
        covers: [string | undefined, string | undefined]
        smart?: import('../../../core/autoMix').MixDecision
        fadeOffset: number
        analysisPreload: boolean
        remote: boolean
        duration: number
        hls: boolean
        settings: State['prefs']
      }
    | undefined
  function planNext() {
    const plan = advance
    if (!plan || !playing || waitingOutput || media.paused || !Number.isFinite(media.duration)) return
    const left = (media.duration - media.currentTime) / media.playbackRate
    if (practice?.sleepId && blocksTransition(practice, left)) {
      handoff.stopOverlap()
      handoff.clearPrepared()
      return
    }
    const lead =
      plan.mode === 'automix'
        ? Math.max(plan.seconds + plan.fadeOffset, plan.smart ? media.duration - plan.smart.exit : 0)
        : plan.mode === 'crossfade'
          ? plan.seconds + plan.fadeOffset
          : 0
    if (
      plan.remote &&
      (media.readyState < 3 ||
        left >
          Math.max(
            plan.settings.preloadSeconds,
            plan.analysisPreload ? Math.max(80, lead + 8) : lead + 5
          ))
    )
      return
    if (liveStream(media) || media.seeking) return
    // After a remote seek, let the current decoder build a short reserve
    // before competing for bandwidth. Always leave time for the next deck.
    if (plan.remote && network && left > lead + 5.5 && engine.buffered < media.playbackRate * 1.25) return
    handoff.prepare(plan.key, plan.id, plan.hls, plan.settings, plan.remote, plan.duration)
    if (plan.mode !== 'normal') handoff.consider(plan.mode, plan.seconds, plan.settings, plan.smart, plan.covers, plan.fadeOffset)
  }
  let firLag = 0
  let advanceTimer = 0
  function scheduleBoundary() {
    clearTimeout(advanceTimer)
    const remaining = (media.duration - media.currentTime) / media.playbackRate
    if (!advance || !playing || media.paused || !Number.isFinite(remaining)) return
    planNext()
    const boundary = advance.smart
      ? media.duration - advance.smart.exit
      : ['automix', 'crossfade'].includes(advance.mode)
        ? advance.seconds + advance.fadeOffset
        : 0
    if ((remaining < 0.15 || (remaining > boundary && remaining - boundary < 0.15)) && remaining > 0)
      advanceTimer = window.setTimeout(scheduleBoundary, 6)
  }
  function tick() {
    if (!id || excerpt || media.readyState < 1) return
    if(wrapLoop())return
    system.clock()
    updateTimerGain()
    engine.buffered = 0
    for (let i = 0; i < media.buffered.length; i++) {
      if (media.buffered.start(i) <= media.currentTime && media.buffered.end(i) > media.currentTime) {
        engine.buffered = media.buffered.end(i) - media.currentTime
        break
      }
    }
    if (advance) scheduleBoundary()
    if (fadeDuration > 0 && Number.isFinite(media.duration))
      fade.gain.setTargetAtTime(
        Math.min(
          1,
          media.currentTime / fadeDuration,
          Math.max(0, media.duration - media.currentTime) / fadeDuration
        ),
        ctx.currentTime,
        0.015
      )
    if ((media.paused && performance.now() - last > 330) || media.seeking) samples.fill(0)
    else analysis.getByteFrequencyData(samples)
    const bins = new Array<number>(samples.length)
    let peak = 0
    for (let i = 0; i < samples.length; i++) {
      bins[i] = samples[i]
      if (samples[i] > samples[peak]) peak = i
    }
    const c = {
      session,
      time: Math.max(0, clockFloor, media.currentTime - (media.paused ? 0 : (firLag + engine.lookahead) * media.playbackRate)),
      duration: !live && Number.isFinite(media.duration) ? media.duration : 0,
      live: live || liveStream(media),
      buffering: engine.waiting || media.readyState < 2,
      bins,
      peak: Math.round((peak * ctx.sampleRate) / 1024)
    }
    notify(c)
    api.clock(c)
  }
  const timer = setInterval(() => {
    if (!media.paused || performance.now() - last < 450) tick()
  }, 40)
  const pcm = pcmStartup(convert, jobs)
  function rejectExcerpt() {
    if (!isPlaybackExcerpt(expectedDuration, media.duration)) return false
    if (playing && !excerpt) {
      excerpt = true
      clearTimeout(stall)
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
      // Paused items may have failed to preload before the first play.
      if (media.error && !network) return void handleMediaError()
      await media.play()
    } catch (e) {
      if (token === session && playing && !media.error && (e as Error).name !== 'AbortError' && !(live && retryStream()))
        report('failed', '无法播放当前媒体')
    }
  }
  // Detaching or obscuring an MV can pause Chromium even after playback
  // started. A connected but hidden PiP source can also stall on canplay.
  let pictureRetry = -1
  let pictureCheck = 0
  function resumeDetached() {
    if (!playing || waitingOutput || !media.paused || media.readyState < 3 || media.error || media.ended || !id) return
    if (isVideo && pictureSession === session) {
      if (pictureRetry === outputEpoch || media.seeking || stopping) return
      pictureRetry = outputEpoch
    } else if (media.isConnected || started && !isVideo) return
    void play()
  }
  function bindPlayback() {
    media.onprogress = () => {
      if (network && playing && !started && !reconnect && !media.error && media.readyState < 3)
        monitor()
    }
    media.onwaiting = () => {
      engine.record('waiting')
      engine.waiting = true
      monitor()
    }
    media.onplaying = () => {
      if (rejectExcerpt()) return
      if (live && playing) {
        clearTimeout(reconnect)
        reconnect = retry = engine.attempt = 0
      }
      engine.waiting = false
      clearTimeout(stall)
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
        if (advance) engine.lastTransition = handoff.reason()
        report('ended', advance ? handoff.finish() : undefined)
      }
    }
    media.onseeked = () => {
      last = performance.now()
      tick()
    }
    media.onloadedmetadata = () => {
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
    if (network && !pcm.reading() && media.error.code === 2 && (reconnect || retryStream())) return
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
      // Clear the failed decoder before a device-ready notification
      // can try to play the previous URL again.
      element.load()
      if (playing && !waitingOutput) void play()
      return
    }
    report('failed', '无法播放，请检查文件或音源可用性')
  }
  bindPlayback()
  let committed: string | undefined,
    stopping = false
  let outputEpoch = 0
  const stopRenderWatch = watchRenderClock(
    ctx,
    () =>
      playing && id && !waitingOutput && !stopping && !media.ended && !media.error
        ? { session, route, media, started, epoch: outputEpoch }
        : null,
    () => void play(),
    async () => {
      if (device === 'native' || !('setSinkId' in ctx)) return
      const output = ctx as AudioContext & { setSinkId: (s: string | { type: 'none' }) => Promise<void> }
      const key = route
      // Chromium skips a request for the already selected sink. Queue both
      // operations together so a later route change always takes precedence.
      try {
        await Promise.all([output.setSinkId({ type: 'none' }), output.setSinkId(device)])
      } catch (error) {
        if (key === route && device) outputs.failed(false)
        throw error
      }
    }
  )
  function apply(s: State) {
    mixer.update(s)
    system.update(s)
    // Keep the browser decoder dormant while the main process owns the clock.
    if (s.mePlayback) s = { ...s, playing: false, deferred: true }
    practice=s.tools
    const p = s.prefs,
      token = s.session
    pcmSession = s.pcmSession ?? token
    allowConversion = p.transcodeFallback
    const changed = token !== session || committed !== s.handoff
    const track = active(s)
    const local =
      changed && token === session + 1 && s.playing && !s.deferred && !s.error &&
      !s.handoff && !s.actualSource && s.transitionFrom == null && s.time === 0 &&
      p.output === 'browser' && p.transition === 'normal' && p.preload &&
      advance?.mode === 'normal' && !advance.remote && !advance.hls &&
      track && !track.source && !track.video && !track.missing
        ? handoff.takeLocal(s.current, track.id)
        : undefined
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
    committed = s.handoff
    outputs.update(s)
    const native = p.output !== 'browser' && !s.outputFallback && !s.mePlayback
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
    // An already buffered source can stay paused without firing canplay
    // again. Check once after the opener has attached the new PiP session.
    if (changed || start || !playing) {
      clearTimeout(pictureCheck)
      if (isVideo && playing) {
        const epoch = outputEpoch
        pictureCheck = window.setTimeout(() => {
          if (pictureSession === token && outputEpoch === epoch) resumeDetached()
        }, 400)
      }
    }
    network = !!track?.source
    cap = p.connectionRetries
    timeout = p.mediaTimeout * 1000
    live = isXmLive(track)
    expectedDuration = network && !isVideo && !live ? s.actualRecording?.duration || track.duration : 0
    if (changed || start) excerpt = false
    const mixing = !live && p.transition !== 'normal' && !!track && !track.video && practice?.b==null && practice?.stopAt==null && !practice?.notes.speed
    const queued = s.next && s.tracks[s.next]
    const repeat = isSingleRepeat(s) && s.next === track?.id
    // Media requests use the queue ID. Timing and transport checks must use
    // the version actually playing, including a recovered or upgraded source.
    const upcoming = (repeat && s.actualRecording) || queued
    // Manual skips can reuse a prepared local file. Remote media still wait
    // for the tail window and are only promoted by the end event.
    const warm = p.transition === 'normal' && p.preload && !s.deferred && !!upcoming &&
      s.next !== track?.id && !!track && !track.video &&
      practice?.b == null && practice?.stopAt == null && !practice?.notes.speed
    advance =
      !live && !isXmLive(upcoming || undefined) && (mixing || warm) &&
      !s.stopping &&
      s.playing &&
      s.nextKey &&
      queued &&
      upcoming &&
      !upcoming.video &&
      !upcoming.missing &&
      !s.error &&
      (repeat || !(s.next === track.id && (s.actualSource || s.handoff)))
        ? {
            key: s.nextKey,
            id: queued.id,
            covers: [track.cover, upcoming.cover],
            mode: p.transition,
            smart: s.autoMix?.session === token && s.autoMix.key === s.nextKey ? s.autoMix.plan : undefined,
            fadeOffset: repeat ? repeatFadeOffset(s) : 0,
            // A staged switch starts before the new recording owns the mix
            // observer. A subsequent seek may leave only the spare's full
            // response to measure. Give it the normal AutoMix lead time.
            analysisPreload: p.transition === 'automix' ||
              (repeat && p.transition === 'crossfade' && !!s.handoff && !s.repeatFade &&
                p.speed === 1 && !upcoming.restricted && !upcoming.noDownload && !s.lxPlayback?.used),
            seconds: mixPlan(p, practice?.notes.measurement?.bpm ?? track.bpm, upcoming.bpm).seconds,
            remote: !!upcoming.source,
            duration: (repeat && s.duration) || upcoming.duration,
            hls: upcoming.format === 'M3U8' || upcoming.source === 'ME',
            settings: p
          }
        : undefined
    handoff.neural(advance?.smart && s.time < advance.smart.exit ? s.autoMix : undefined, p)
    // An edit can replace the candidate before the new remote preload window.
    // Release the superseded decoder immediately, even while seeking.
    if (handoff.blending() && (p.transition !== 'automix' || p.speed !== 1 || fx.tape || !mixing || s.stopping))
      handoff.stopOverlap()
    if (s.tools?.sleepId && !s.nextKey) handoff.stopOverlap()
    // Dropping a partially loaded online deck on pause can make Chromium
    // resume from a byte range, leaving AutoMix without a complete input.
    if (advance) handoff.retain(advance.key, advance.id, p.autoSwitch)
    else if (
      !changed && !playing && mixing && p.transition === 'automix' && !s.stopping &&
      s.autoMix?.session === token && s.autoMix.key === s.nextKey &&
      s.autoMix.status !== 'unsupported' && queued && upcoming && upcoming.source && !handoff.blending()
    ) handoff.retain(s.autoMix.key, queued.id, p.autoSwitch)
    else handoff.clearPrepared()
    if (!s.playing || (!mixing && !next && s.transitionFrom != null && !s.handoff)) handoff.stopOverlap()
    fadeDuration = track?.video || mixing ? 0 : p.fade / 1000
    if (!fadeDuration) fade.gain.cancelScheduledValues(ctx.currentTime)
    if ((changed && (!next || local)) || !fadeDuration) fade.gain.value = fadeDuration && s.time === 0 ? 0 : 1
    if (changed || !playing) {
      clearTimeout(stall)
      clearTimeout(reconnect)
      reconnect = 0
      engine.waiting = false
    }
    if (changed) {
      retryManifest = undefined
      openLive = undefined
      engine.attempt = retry = 0
    }
    dsp.configure(p, track, changed && (!next || !!local),practice?.notes, !!playing && !s.stopping)
    localStorage.setItem('rate', String(p.autoRate ? 0 : p.rate))
    if (changed) {
      if (!next) endStream(media)
      clockFloor = 0
      if (next) {
        // The handover publishes the incoming media time before latency compensation.
        // Do not report an earlier timestamp while the effect pipeline catches up.
        clockFloor = promoted ? s.time : Math.max(media.currentTime, s.time)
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
        media = next
        bindPlayback()
      } else media.pause()
      session = token
      id = s.deferred ? '' : active(s)?.id || ''
      started = false
      pcm.reset()
      desired = live ? 0 : s.time
      if (next) {
        started = !promoted || handoff.blending()
        if (handoff.blending()) report('started')
        if (promoted && media.readyState < 3) monitor(true)
        engine.waiting = false
        tick()
      } else if (id && hls) {
        media.removeAttribute('src')
        media.load()
        const attach = () => {
          if (token !== session) return
          if (live) monitor(true)
          void attachStream(
            media,
            id,
            () => session === token && playing && !waitingOutput,
            () => {
              if (session !== token) return
              // A failed paused manifest leaves a detached MediaSource. Only
              // reconnect on explicit play, never skip or retry while idle.
              if (!playing) {
                if (!live) retryManifest = attach
                return
              }
              if (!live || !retryStream()) report('failed', 'HLS 播放失败')
            },
            p,
            String(token)
          ).then(() => {
            if (session === token && playing && !reconnect) void play()
          })
        }
        if (live) openLive = attach
        attach()
      } else if (id) {
        media.src = 'light://media/' + id + '?session=' + session
        media.load()
      } else {
        media.removeAttribute('src')
        media.load()
      }
    }
    const reopen = !changed && start && retryManifest
    if (reopen) {
      retryManifest = undefined
      reopen()
    }
    if (live && !changed) {
      const loader = streamInfo(media)
      if (!playing) loader?.stopLoad()
      else if (start && (!loader || media.error || media.ended)) openLive?.()
      else if (start && loader) {
        loader.startLoad(-1)
        const edge = loader.liveSyncPosition
        if (edge != null && Number.isFinite(edge)) media.currentTime = edge
      }
    }
    const target = native ? 'native' : s.deviceMissing || s.outputFallback ? '' : p.device
    if (target !== device) void routeTo(target)
    else if (target === 'native' && tap && ((changed && !next) || start || !playing))
      tap.port.postMessage(playing ? pcmSession : -1)
    // Keep pause ramps independent of track fades and gapless source swaps.
    const smooth =
      p.smoothPause &&
      !s.tools?.sleepResult &&
      !s.deviceMissing &&
      !s.outputFallback &&
      !track?.video &&
      target !== 'native' &&
      !changed &&
      !s.error
    if (changed || start || (!smooth && !s.stopping)) {
      clearTimeout(pauseTimer)
      pauseTimer = 0
      pauseGain.gain.cancelScheduledValues(ctx.currentTime)
      if (smooth && start) {
        pauseGain.gain.setValueAtTime(media.paused ? 0 : pauseGain.gain.value, ctx.currentTime)
        pauseGain.gain.linearRampToValueAtTime(1, ctx.currentTime + p.resumeFadeMs / 1000)
      } else pauseGain.gain.setValueAtTime(1, ctx.currentTime)
    }
    if (s.stopping && !stopping) {
      pauseGain.gain.cancelAndHoldAtTime(ctx.currentTime)
      pauseGain.gain.linearRampToValueAtTime(0, ctx.currentTime + p.stopFadeMs / 1000)
    } else if (!s.stopping && stopping) {
      pauseGain.gain.cancelScheduledValues(ctx.currentTime)
      pauseGain.gain.setValueAtTime(1, ctx.currentTime)
    }
    stopping = !!s.stopping
    if (!playing) {
      if (wasPlaying && smooth && !media.paused && !media.ended) {
        pauseGain.gain.cancelAndHoldAtTime(ctx.currentTime)
        pauseGain.gain.linearRampToValueAtTime(0, ctx.currentTime + p.pauseFadeMs / 1000)
        pauseTimer = window.setTimeout(finishPause, p.pauseFadeMs + 10)
      } else if (!pauseTimer) media.pause()
    } else if (!next && (start || changed)) {
      if (!changed && !reopen && media.error && network && !live) {
        // Chromium can reuse a failed paused response on load(). Keep the
        // session and playhead, but give this retry a fresh resource URL.
        if (media.src.startsWith('light://media/')) {
          const address = new URL(media.src)
          address.searchParams.set('resume', String(outputEpoch))
          media.src = address.href
        }
        media.load()
      }
      monitor(true)
    }
    media.defaultPlaybackRate = practice?.notes.speed || (track?.video ? p.videoSpeed : p.speed)
    if (!handoff.blending()) media.playbackRate = media.defaultPlaybackRate
    updateTimerGain()
    firLag = fx.fir ? fx.firLatency / ctx.sampleRate : 0
    if (!handoff.blending()) media.preservesPitch = !fx.tape
    amp.gain.setTargetAtTime(
      p.mute ? 0 : active(s)?.video && p.separateVideoVolume ? p.videoVolume : p.volume,
      ctx.currentTime,
      0.018
    )
    eq.forEach((b, i) => b.gain.setTargetAtTime(fx.parametric ? 0 : fx.eq[i], ctx.currentTime, 0.015))
    // End stops are true bypasses, even at 96/192 kHz.
    glide(ctx, high.frequency, fx.high <= 20 ? 0 : fx.high)
    glide(ctx, low.frequency, fx.low >= 20000 ? ctx.sampleRate / 2 : Math.min(ctx.sampleRate / 2, fx.low))
    balance(fx)
    if (playing && !reopen && (!next || promoted) && (changed || start) && !(changed && hls && !promoted)) void play()
    // Start the following local read without waiting for the playing event
    // or the 40 ms clock. Network and device handoffs keep their own timing.
    if (
      changed && advance?.mode === 'normal' && p.output === 'browser' &&
      !network && !hls && !advance.remote && !advance.hls && !waitingOutput &&
      !s.handoff && !s.actualSource
    ) handoff.prepare(advance.key, advance.id, false, p, false)
  }
  const probeOff = api.onProbe(({ id, track }) => {
    if (!track) {
      cancelProbe()
      return
    }
    void available(track, id)
      .then((ok) => api.probed(id, ok))
      .catch(() => api.probed(id, false))
  })
  const off = api.onState(apply)
  const offClock = api.onClock((c) => {
    if (c.session !== session) return
    system.clock(c)
    notify(c)
  })
  void api.initial().then((x) => {
    if (session < 0) apply(x)
  })
  const stop = api.onSeek((c) => {
    if (c.session === session) {
      outputEpoch++
      handoff.stopOverlap()
      if (pauseTimer) finishPause()
      dsp.flush()
      clockFloor = 0
      mixer.reset()
      desired = c.time
      if (media.readyState >= 1) media.currentTime = c.time
    }
  })
  return () => {
    window.removeEventListener('online', resumeLive)
    endStream(media)
    off()
    offClock()
    route++
    clearTimeout(stall)
    clearTimeout(reconnect)
    probeOff()
    mixer.close()
    handoff.close()
    cancelProbe()
    system.dispose()
    outputs.dispose()
    tap?.disconnect()
    stop()
    clearTimeout(reconnect)
    clearTimeout(pauseTimer)
    clearTimeout(advanceTimer)
    clearTimeout(pictureCheck)
    clearInterval(timer)
    pcm.reset()
    stopRenderWatch()
    dsp.close()
    spectrumBus = undefined
    void ctx.close()
  }
}
