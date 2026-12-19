import type { Prefs, Track } from '../../../shared/model'
import { tagGain } from '../../../core/discovery'
import { targetGain } from '../../../core/loudness'
import type { PlaybackNotes } from '../../../shared/playbackTools'
import { sound } from '../../../shared/effects'
import { listeningNode } from './listeningNode'
import processURL from './signal.js?url&no-inline'
type PlaybackEvent = 'started' | 'ended' | 'failed' | 'waiting' | 'retry'
export const engine = {
  events: [] as { time: string; event: PlaybackEvent }[],
  record(event: PlaybackEvent) {
    this.events.unshift({ time: new Date().toTimeString().slice(0, 8), event })
    if (this.events.length > 30) this.events.pop()
  },
  state: 'loading',
  sampleRate: 0,
  latency: 0,
  device: '',
  buffered: 0,
  lastTransition: '',
  waiting: false,
  attempt: 0
}
export function setupSound(
  ctx: AudioContext,
  pan: StereoPannerNode,
  comp: DynamicsCompressorNode,
  analysis: AnalyserNode,
  delay: DelayNode,
  echo: GainNode
) {
  engine.sampleRate = ctx.sampleRate
  engine.latency = ctx.baseLatency
  const feedback = ctx.createGain()
  feedback.gain.value = 0
  echo.connect(feedback)
  feedback.connect(delay)
  const gain = ctx.createGain(),
    limit = ctx.createDynamicsCompressor()
  limit.threshold.value = -1
  limit.knee.value = 0
  limit.attack.value = 0.001
  limit.release.value = 0.06
  limit.ratio.value = 1
  comp.connect(gain)
  const listening = listeningNode(ctx, gain, limit)
  limit.connect(analysis)
  const reverb = Array.from({ length: 4 }, (_, i) => {
    const wet = ctx.createGain(),
      d = ctx.createDelay(),
      feedback = ctx.createGain()
    wet.gain.value = 0
    feedback.gain.value = 0
    pan.connect(d)
    d.connect(feedback)
    feedback.connect(d)
    d.connect(wet)
    wet.connect(comp)
    return { wet, d, feedback, seconds: [0.023, 0.031, 0.037, 0.043][i] }
  })
  const filters = Array.from({ length: 5 }, () => {
    const f = ctx.createBiquadFilter()
    f.type = 'peaking'
    return f
  })
  let signal: AudioWorkletNode | undefined,
    config: Record<string, unknown> = {}
  const ready = ctx.audioWorklet
    .addModule(processURL)
    .then(() => {
      signal = new AudioWorkletNode(ctx, 'light-signal', { outputChannelCount: [2] })
      limit.disconnect()
      limit.connect(signal)
      signal.connect(analysis)
      signal.port.postMessage(config)
      engine.state = 'active'
      signal.onprocessorerror = () => {
        limit.disconnect()
        signal?.disconnect()
        limit.connect(analysis)
        engine.state = 'failed'
      }
    })
    .catch(() => {
      engine.state = 'unavailable'
    })
  function configure(p: Prefs, t: Track | undefined, reset = false, notes?: PlaybackNotes) {
    listening.configure(p, reset)
    const fx = p.effectsOn ? p : sound
    const { pitch, stereo, karaoke, taps, fir, limiter } = fx
    config = { pitch: fx.tape ? 0 : pitch, stereo, karaoke, limiter, taps: fir ? taps : null, reset }
    signal?.port.postMessage(config)
    filters.forEach((f, i) => {
      f.frequency.value = Math.min(ctx.sampleRate / 2, fx.centers[i])
      f.Q.value = Math.max(0.01, fx.centers[i] / fx.widths[i])
      f.gain.setTargetAtTime(fx.parametric ? fx.peaks[i] : 0, ctx.currentTime, 0.01)
    })
    const db = tagGain(t, fx.albumGain)
    const album = notes?.albumAnalysis
    gain.gain.setTargetAtTime(
      album?.target
        ? 10 ** (targetGain(album, album.target) / 20)
        : notes?.target && notes.measurement
          ? 10 ** (targetGain(notes.measurement, notes.target) / 20)
          : fx.replay
            ? 10 ** (db / 20)
            : 1,
      ctx.currentTime,
      0.01
    )
    comp.threshold.value = fx.threshold
    comp.ratio.value = fx.compress ? fx.ratio : 1
    limit.ratio.value = limiter ? 20 : 1
    delay.delayTime.value = fx.echoDelay / 1000
    feedback.gain.value = fx.echoFeedback / 100
    echo.gain.value = fx.echo
    for (const bus of reverb) {
      bus.d.delayTime.value = (bus.seconds * fx.room) / 45
      bus.feedback.gain.value = fx.reverb ? fx.reverbFeedback / 100 : 0
      bus.wet.gain.value = fx.reverb / 300
    }
  }
  return {
    ready, filters, configure,
    flush: () => {
      listening.flush()
      signal?.port.postMessage({ ...config, reset: true })
    }
  }
}
