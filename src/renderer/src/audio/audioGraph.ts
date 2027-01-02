import { secondsToEnd, sleepFade } from '../../../core/sleepClock'
import { frequencies, type State } from '../../../shared/model'
import { sampleRates } from '../../../shared/output'
import type { sound } from '../../../shared/effects'
import { setupSound } from './dsp'
import { glide, stereoInput } from './mixing'

export function createAudioContext(state: State) {
  // 静音上下文为原生输出提供时钟。双画布高负载下短暂的调度迟到会让读回跳过整周期，
  // 普通独占多留一个 10 毫秒调度间隔。设备写入周期和每块 PCM 的帧数不随之改变。
  // 仅在开图时选择，保留低延迟和共享模式的响应速度，切换设备时不重建音频图。
  const exclusive = state.prefs.output === 'exclusive' && !state.prefs.lowLatency &&
    !state.outputFallback && !state.mePlayback
  const initial = Number(localStorage.getItem('rate'))
  let ctx: AudioContext
  try {
    ctx = new AudioContext({
      latencyHint: navigator.userAgent.includes('Windows') ? (exclusive ? 0.04 : 'playback') : 'interactive',
      ...(sampleRates.includes(initial) ? { sampleRate: initial } : {})
    })
  } catch {
    ctx = new AudioContext()
  }
  return ctx
}

type PauseChange = {
  changed: boolean
  start: boolean
  wasPlaying: boolean
  native: boolean
  video: boolean
}

// 两台共用的效果链。睡眠、暂停与首尾渐变各有独立增益，任一包络重排时不覆盖另外两条。
export function audioGraph(ctx: AudioContext, input: AudioNode, current: () => HTMLMediaElement) {
  const eq = frequencies.map((freq) => {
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
  const samples = new Uint8Array(analysis.fftSize / 2)
  function sample(silent: boolean) {
    if (silent) samples.fill(0)
    else analysis.getByteFrequencyData(samples)
    const bins = new Array<number>(samples.length)
    let peak = 0
    for (let i = 0; i < samples.length; i++) {
      bins[i] = samples[i]
      if (samples[i] > samples[peak]) peak = i
    }
    return { bins, peak: Math.round((peak * ctx.sampleRate) / analysis.fftSize) }
  }
  let prev = input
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
  function updateTimerGain(media: HTMLMediaElement, playing: boolean, practice: State['tools'], isVideo: boolean) {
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
    current().pause()
  }
  fade.connect(ctx.destination)
  let stopping = false
  let fadeDuration = 0

  function tick(media: HTMLMediaElement, playing: boolean, practice: State['tools'], video: boolean) {
    updateTimerGain(media, playing, practice, video)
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
  }
  function setFade(seconds: number, reset: boolean, time: number) {
    fadeDuration = seconds
    if (!fadeDuration) fade.gain.cancelScheduledValues(ctx.currentTime)
    if (reset || !fadeDuration) fade.gain.value = fadeDuration && time === 0 ? 0 : 1
  }
  function updatePause(s: State, { changed, start, wasPlaying, native, video }: PauseChange) {
    const media = current()
    const p = s.prefs
    // 暂停渐变独立于曲目淡化和无缝换源。
    const smooth =
      p.smoothPause &&
      !s.tools?.sleepResult &&
      !s.deviceMissing &&
      !s.outputFallback &&
      !video &&
      !native &&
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
    if (!s.playing) {
      if (wasPlaying && smooth && !media.paused && !media.ended) {
        pauseGain.gain.cancelAndHoldAtTime(ctx.currentTime)
        pauseGain.gain.linearRampToValueAtTime(0, ctx.currentTime + p.pauseFadeMs / 1000)
        pauseTimer = window.setTimeout(finishPause, p.pauseFadeMs + 10)
      } else if (!pauseTimer) media.pause()
    }
  }

  function updateFilters(p: State['prefs'], fx: typeof sound, video: boolean) {
    amp.gain.setTargetAtTime(
      p.mute ? 0 : video && p.separateVideoVolume ? p.videoVolume : p.volume,
      ctx.currentTime,
      0.018
    )
    eq.forEach((b, i) => b.gain.setTargetAtTime(fx.parametric ? 0 : fx.eq[i], ctx.currentTime, 0.015))
    // 即使采样率为 96 或 192 kHz，两个端点也完全旁路。
    glide(ctx, high.frequency, fx.high <= 20 ? 0 : fx.high)
    glide(ctx, low.frequency, fx.low >= 20000 ? ctx.sampleRate / 2 : Math.min(ctx.sampleRate / 2, fx.low))
    balance(fx)
  }

  return {
    analysis, dsp, fade, sample, setFade, tick, updateTimerGain, updateFilters, updatePause,
    get stopping() { return stopping },
    finishPendingPause() {
      if (pauseTimer) finishPause()
    },
    close() {
      clearTimeout(pauseTimer)
      dsp.close()
    }
  }
}
