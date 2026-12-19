import type { Prefs, Track } from '../../../shared/model'
import { tagGain } from '../../../core/discovery'
import { targetGain } from '../../../core/loudness'
import type { PlaybackNotes } from '../../../shared/playbackTools'
import { sound } from '../../../shared/effects'
import { listeningNode } from './listeningNode'
import { glide, spatialBus } from './mixing'
import processURL from './signal.js?url&no-inline'
import { viperPlan } from './viper'
import { impulseNode } from './impulseNode'
import { deviceCorrection } from './ddcLibrary'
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
  lookahead: 0,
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
  analysis: AnalyserNode
) {
  engine.sampleRate = ctx.sampleRate
  engine.latency = ctx.baseLatency
  engine.state = 'loading'
  engine.lookahead = 0
  const space = spatialBus(ctx, pan, comp)
  const gain = ctx.createGain(),
    limit = ctx.createDynamicsCompressor()
  limit.threshold.value = -1
  limit.knee.value = 0
  limit.attack.value = 0.001
  limit.release.value = 0.06
  limit.ratio.value = 1
  comp.connect(gain)
  // Apply the device/ear correction to the combined dry and convolved signal.
  const irOutput = ctx.createGain()
  const impulse = impulseNode(ctx, gain, irOutput)
  const ddc = deviceCorrection(ctx.sampleRate)
  const listening = listeningNode(ctx, irOutput, limit)
  let current: typeof sound = sound
  limit.connect(analysis)
  const filters = Array.from({ length: 5 }, () => {
    const f = ctx.createBiquadFilter()
    f.type = 'peaking'
    return f
  })
  let signal: AudioWorkletNode | undefined,
    config: Record<string, unknown> = {}
  let padding = 0
  function refreshLatency() {
    engine.lookahead = (128 + padding) / ctx.sampleRate
    engine.latency = ctx.baseLatency + engine.lookahead
  }
  const ready = ctx.audioWorklet
    .addModule(processURL)
    .then(() => {
      signal = new AudioWorkletNode(ctx, 'light-signal', {
        outputChannelCount: [2],
        processorOptions: { lookahead: true }
      })
      refreshLatency()
      comp.ratio.value = 1
      limit.ratio.value = 1
      limit.disconnect()
      limit.connect(signal)
      signal.connect(analysis)
      ddc.attach(signal)
      signal.port.postMessage(config)
      engine.state = 'active'
      listening.protect(true)
      impulse.configure(current, false)
      signal.onprocessorerror = () => {
        limit.disconnect()
        signal?.disconnect()
        limit.connect(analysis)
        listening.protect(false)
        engine.state = 'failed'
        engine.lookahead = 0
        engine.latency = ctx.baseLatency
        comp.ratio.value = Number(config.ratio) || 1
        limit.ratio.value = config.limiter ? 20 : 1
        impulse.configure(sound, true)
      }
    })
    .catch(() => {
      engine.state = 'unavailable'
    })
  function configure(p: Prefs, t: Track | undefined, reset = false, notes?: PlaybackNotes) {
    listening.configure(p, reset)
    ddc.configure(p)
    const fx = p.effectsOn ? p : sound
    current = fx
    if (signal && engine.state === 'active') impulse.configure(fx, reset)
    const { pitch, stereo, karaoke, taps, fir, limiter } = fx
    const viper = viperPlan(fx, ctx.sampleRate)
    padding = viper?.padding ?? 0
    if (signal && engine.state === 'active') refreshLatency()
    config = {
      pitch: fx.tape ? 0 : pitch,
      stereo,
      karaoke,
      limiter,
      taps: fir ? taps : null,
      // Track and album corrections can apply even with the effects rack off.
      protect: !!(
        notes?.albumAnalysis?.target || (notes?.target && notes.measurement) ||
        fx.echo || fx.reverb || fx.replay || fx.parametric || fx.eq.some(Boolean) ||
        fx.fidelity || fx.subBass || fx.surround || fx.punch || fx.soundScene !== 'off' ||
        (p.effectsOn && (p.earEnabled || p.deviceVoice !== 'flat'))
      ),
      viper,
      reset
    }
    config.threshold = fx.threshold
    config.ratio = fx.compress ? fx.ratio : 1
    signal?.port.postMessage(config)
    filters.forEach((f, i) => {
      glide(ctx, f.frequency, Math.min(ctx.sampleRate / 2, fx.centers[i]))
      glide(ctx, f.Q, Math.max(0.01, fx.centers[i] / fx.widths[i]))
      glide(ctx, f.gain, fx.parametric ? fx.peaks[i] : 0)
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
    glide(ctx, comp.threshold, fx.threshold)
    if (engine.state !== 'active') comp.ratio.value = fx.compress ? fx.ratio : 1
    limit.ratio.value = limiter && engine.state !== 'active' ? 20 : 1
    space.configure(fx, reset)
  }
  return {
    ready, filters, configure,
    close: () => {
      ddc.close()
      space.close()
    },
    flush: () => {
      space.flush()
      listening.flush()
      impulse.flush()
      signal?.port.postMessage({ ...config, reset: true })
    }
  }
}
