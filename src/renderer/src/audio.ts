import { audioHandoff } from './audioHandoff'
import { setupSound, engine } from './dsp'
import { sound } from '../../shared/effects'
import { available, cancelProbe, attachStream, endStream } from './movie'
import { active, frequencies, type State, type Bridge, type Clock } from '../../shared/model'
declare global {
  interface Window {
    light: Bridge
  }
}
export const api = window.light
export const role = location.hash.slice(1) || 'main'
export let media = document.createElement('video')
media.crossOrigin = 'anonymous'
media.preload = 'auto'
media.playsInline = true
const preload = new Audio()
preload.crossOrigin = 'anonymous'
preload.preload = 'metadata'

// Tap the post-effects signal only while a spectrum is visible. Reading the
// clock's analyser on every refresh would change its smoothing and peak reports.
let spectrumBus: { source: AnalyserNode; ready: (token: number) => boolean } | undefined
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
    ctx = new AudioContext(
      [44100, 48000, 88200, 96000, 192000].includes(initial) ? { sampleRate: initial } : {}
    )
  } catch {
    ctx = new AudioContext()
  }
  const handoff = audioHandoff(ctx, media, api, () => session),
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
  const echo = ctx.createGain(),
    delay = ctx.createDelay()
  delay.delayTime.value = 0.29
  analysis.fftSize = 1024
  analysis.smoothingTimeConstant = 0.65
  const dsp = setupSound(ctx, pan, comp, analysis, delay, echo)
  const fade = ctx.createGain()
  let prev: AudioNode = handoff.output
  for (const node of [...eq, ...dsp.filters, low, high, pan, comp]) {
    prev.connect(node)
    prev = node
  }
  analysis.connect(amp)
  const pauseGain = ctx.createGain()
  amp.connect(pauseGain)
  pauseGain.connect(fade)
  let pauseTimer = 0
  function finishPause() {
    clearTimeout(pauseTimer)
    pauseTimer = 0
    media.pause()
  }
  fade.connect(ctx.destination)
  pan.connect(delay)
  delay.connect(echo)
  echo.connect(comp)
  const samples = new Uint8Array(512)
  let session = -1,
    id = '',
    playing = false,
    fallback = false,
    last = -1000,
    started = false,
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
  const routeTo = async (target: string) => {
    const key = ++route
    device = target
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
            if (playing && device === 'native' && data.token === session)
              api.pcm(session, ctx.sampleRate, data.bytes)
          }
          tap.onprocessorerror = () => {
            console.error('PCM processing failed')
            void api.send({ type: 'settings', patch: { output: 'browser' } })
          }
        }
        fade.disconnect(ctx.destination)
        if ('setSinkId' in ctx) await output.setSinkId({ type: 'none' }).catch(() => {})

        if (route === key) tap.port.postMessage(playing ? session : -1)
      } else {
        fade.connect(ctx.destination)
        if ('setSinkId' in ctx) await output.setSinkId(target)
      }
    } catch (e) {
      console.error('Output failed', e instanceof Error ? e.name : 'invalid')
      if (key === route && target)
        void api.send({ type: 'settings', patch: { device: '', output: 'browser' } })
    }
  }
  const changeDevice = async () => {
    if (!device || device === 'native') return
    const list = await navigator.mediaDevices.enumerateDevices().catch(() => [])
    if (
      list.length &&
      device !== 'native' &&
      !list.some((d) => d.kind === 'audiooutput' && d.deviceId === device)
    )
      void api.send({ type: 'settings', patch: { device: '' } })
  }
  navigator.mediaDevices.addEventListener('devicechange', changeDevice)
  const report = (event: 'failed' | 'started' | 'ended', msg?: string) => api.report(session, event, msg)
  let retry = 0,
    cap = 2,
    fadeDuration = 0,
    network = false
  let reconnect = 0,
    stall = 0,
    timeout = 15000
  function retryStream() {
    if (!network || !playing || retry >= cap || reconnect) return false
    const token = session
    engine.attempt = ++retry
    desired = media.currentTime || desired
    clearTimeout(stall)
    reconnect = window.setTimeout(() => {
      reconnect = 0
      if (token !== session || !playing) return
      media.load()
      void play()
    }, retry * 600)
    return true
  }
  function monitor() {
    clearTimeout(stall)
    if (network && playing && !reconnect)
      stall = window.setTimeout(() => {
        if (playing && media.readyState < 3 && !media.ended && !retryStream())
          report('failed', '媒体缓冲超时')
      }, timeout)
  }
  let clockFloor = 0
  function tick() {
    if (!id || media.readyState < 1) return
    engine.buffered = media.buffered.length
      ? Math.max(0, media.buffered.end(media.buffered.length - 1) - media.currentTime)
      : 0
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
    const bins = Array.from(samples)
    const c = {
      session,
      time: Math.max(clockFloor, media.currentTime),
      duration: Number.isFinite(media.duration) ? media.duration : 0,
      bins,
      peak: Math.round((bins.indexOf(Math.max(...bins)) * ctx.sampleRate) / 1024)
    }
    notify(c)
    api.clock(c)
  }
  const timer = setInterval(() => {
    if (!media.paused || performance.now() - last < 450) tick()
  }, 40)
  const play = async () => {
    const token = session
    try {
      await ctx.resume()
      if (token === session && playing && !waitingOutput) await media.play()
    } catch (e) {
      if (token === session && playing && !media.error && (e as Error).name !== 'AbortError')
        report('failed', '无法播放当前媒体')
    }
  }
  function bindPlayback() {
    media.onwaiting = () => {
      engine.waiting = true
      monitor()
    }
    media.onplaying = () => {
      engine.waiting = false
      clearTimeout(stall)
      if (playing && !started) {
        started = true
        report('started')
      }
    }
    media.onpause = () => {
      last = performance.now()
    }
    media.onended = () => {
      if (playing && media.ended) report('ended')
    }
    media.onseeked = () => {
      last = performance.now()
      tick()
    }
    media.onloadedmetadata = () => {
      if (desired > 0 && Number.isFinite(media.duration))
        media.currentTime = Math.min(desired, media.duration)
      tick()
    }
    media.onerror = async () => {
      if (!id) return
      const token = session
      if (network && playing && media.error?.code === 2 && (reconnect || retryStream())) return
      if (!fallback && /^[a-f0-9]{64}$/.test(id)) {
        fallback = true
        const err = await api.send({ type: 'convert', id })
        if (token !== session) return
        if (!err) {
          media.src = 'light://pcm/' + id
          if (playing) void play()
          return
        }
      }
      report('failed', '无法播放，请检查文件或音源可用性')
    }
  }
  bindPlayback()
  let committed: string | undefined
  function apply(s: State) {
    const p = s.prefs,
      token = s.session
    const changed = token !== session || committed !== s.handoff
    const next = changed && s.playing ? handoff.commit(s.handoff) : undefined
    committed = s.handoff
    const resume = waitingOutput && (!!s.outputInfo || p.output === 'browser')
    waitingOutput = p.output !== 'browser' && s.playing && !s.outputInfo
    if (waitingOutput) {
      media.pause()
      void ctx.resume()
    }
    const wasPlaying = playing
    const start = s.playing && (!playing || resume)
    playing = s.playing
    const track = active(s),
      fx = p.effectsOn ? p : sound
    const hls = track?.format === 'M3U8' || (track?.source === 'ME' && !track.video && !s.actualSource)
    network = !!track?.source
    cap = p.connectionRetries
    timeout = p.mediaTimeout * 1000
    fadeDuration = track?.video ? 0 : p.fade / 1000
    if ((changed && !next) || !fadeDuration) fade.gain.value = fadeDuration && s.time === 0 ? 0 : 1
    if (changed || !playing) {
      clearTimeout(stall)
      clearTimeout(reconnect)
      reconnect = 0
      engine.waiting = false
    }
    if (changed) engine.attempt = retry = 0
    dsp.configure(p, track, changed && !next)
    localStorage.setItem('rate', String(p.autoRate ? 0 : p.rate))
    if (changed) {
      if (!next) endStream()
      clockFloor = 0
      if (next) {
        clockFloor = Math.max(media.currentTime, s.time)
        media.onwaiting =
          media.onplaying =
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
      fallback = false
      desired = s.time
      if (next) {
        started = true
        engine.waiting = false
        tick()
      } else if (id && hls) {
        media.removeAttribute('src')
        media.load()
        void attachStream(
          media,
          id,
          () => session === token,
          () => report('failed', 'HLS 播放失败')
        ).then(() => {
          if (session === token && playing) void play()
        })
      } else if (id) {
        media.src = 'light://media/' + id + '?session=' + session
        media.load()
      } else {
        media.removeAttribute('src')
        media.load()
      }
    }
    const target = p.output === 'browser' ? p.device : 'native'
    if (target !== device) void routeTo(target)
    else if (target === 'native' && tap && ((changed && !next) || start || !playing))
      tap.port.postMessage(playing ? session : -1)
    // Keep pause ramps independent of track fades and gapless source swaps.
    const smooth = p.smoothPause && !track?.video && target !== 'native' && !changed && !s.error
    if (changed || start || !smooth) {
      clearTimeout(pauseTimer)
      pauseTimer = 0
      pauseGain.gain.cancelScheduledValues(ctx.currentTime)
      if (smooth && start) {
        pauseGain.gain.setValueAtTime(media.paused ? 0 : pauseGain.gain.value, ctx.currentTime)
        pauseGain.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.11)
      } else pauseGain.gain.setValueAtTime(1, ctx.currentTime)
    }
    if (!playing) {
      if (wasPlaying && smooth && !media.paused && !media.ended) {
        pauseGain.gain.cancelAndHoldAtTime(ctx.currentTime)
        pauseGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.075)
        pauseTimer = window.setTimeout(finishPause, 85)
      } else if (!pauseTimer) media.pause()
    } else if (!next && (start || changed)) {
      if (!changed && media.error && network) media.load()
      monitor()
    }
    media.defaultPlaybackRate = track?.video ? p.videoSpeed : p.speed
    media.playbackRate = media.defaultPlaybackRate
    media.preservesPitch = !fx.tape
    amp.gain.setTargetAtTime(
      p.mute ? 0 : active(s)?.video && p.separateVideoVolume ? p.videoVolume : p.volume,
      ctx.currentTime,
      0.018
    )
    eq.forEach((b, i) => b.gain.setTargetAtTime(fx.parametric ? 0 : fx.eq[i], ctx.currentTime, 0.015))
    high.frequency.value = fx.high
    low.frequency.value = fx.low
    pan.pan.value = fx.pan
    pan.channelCount = fx.mono ? 1 : 2
    pan.channelCountMode = 'explicit'
    if (playing && !next && (changed || start) && !(changed && hls)) void play()
    if (!p.preload && preload.hasAttribute('src')) {
      preload.removeAttribute('src')
      preload.load()
    }
    if (
      p.preload &&
      !s.deferred &&
      (!s.next || s.tracks[s.next]?.format !== 'M3U8') &&
      s.next &&
      s.next !== id &&
      preload.src !== 'light://media/' + s.next &&
      /^[0-9a-f]{64}$/.test(s.next)
    )
      preload.src = 'light://media/' + s.next
  }
  const probeOff = api.onProbe(({ id, track }) => {
    if (!track) {
      cancelProbe()
      return
    }
    void available(track)
      .then((ok) => api.probed(id, ok))
      .catch(() => api.probed(id, false))
  })
  const off = api.onState(apply)
  void api.initial().then((x) => {
    if (session < 0) apply(x)
  })
  const stop = api.onSeek((c) => {
    if (c.session === session) {
      if (pauseTimer) finishPause()
      dsp.flush()
      clockFloor = 0
      desired = c.time
      if (media.readyState >= 1) media.currentTime = c.time
    }
  })
  return () => {
    endStream()
    off()
    route++
    clearTimeout(stall)
    clearTimeout(reconnect)
    probeOff()
    handoff.close()
    cancelProbe()
    navigator.mediaDevices.removeEventListener('devicechange', changeDevice)
    tap?.disconnect()
    stop()
    clearTimeout(reconnect)
    clearTimeout(pauseTimer)
    clearInterval(timer)
    spectrumBus = undefined
    void ctx.close()
  }
}
