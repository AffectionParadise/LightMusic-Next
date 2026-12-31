import type { Prefs, Track } from '../../../shared/model'
import { playbackGain } from '../../../core/playbackControl'
import type { PlaybackNotes } from '../../../shared/playbackTools'
import { sound } from '../../../shared/effects'
import { listeningNode } from './listeningNode'
import { glide, onProcessorFailure, spatialBus } from './mixing'
import processURL from './signal.js?worker&url'
import { viperPlan } from './viper'
import { impulseNode } from './impulseNode'
import { cinemaRoom } from './cinemaRoom'
import { gainMeter } from './gainMeter'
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
  // 在干声与卷积信号合并后应用设备和听力校正。
  const irOutput = ctx.createGain()
  const impulse = impulseNode(ctx, gain, irOutput)
  const ddc = deviceCorrection(ctx.sampleRate)
  const roomOutput = ctx.createGain()
  const room = cinemaRoom(ctx, irOutput, roomOutput)
  const listening = listeningNode(ctx, roomOutput, limit)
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
  let gainRevision = 0, gainTrack: string | undefined
  function refreshLatency() {
    engine.lookahead = (128 + padding) / ctx.sampleRate
    engine.latency = ctx.baseLatency + engine.lookahead
  }
  let closed = false, linked = false, protectingMix = false
  function bypass(state: 'failed' | 'unavailable') {
    if (closed || ctx.state === 'closed') return
    const failed = signal
    signal = undefined
    gainMeter.publish()
    // 安装中断也先恢复原路由。
    limit.connect(analysis)
    if (failed) {
      if (linked) limit.disconnect(failed)
      failed.disconnect()
      failed.port.close()
    }
    ddc.close()
    engine.state = state
    engine.lookahead = 0
    engine.latency = ctx.baseLatency
    comp.ratio.value = Number(config.ratio) || 1
    limit.ratio.value = config.limiter ? 20 : 1
    listening.protect(false)
    impulse.configure(sound, true)
  }
  function post(message: Record<string, unknown>) {
    try {
      signal?.port.postMessage(message)
    } catch {
      bypass('failed')
    }
  }
  const ready = ctx.audioWorklet
    .addModule(processURL)
    .then(() => {
      if (closed || ctx.state === 'closed') return
      const next = new AudioWorkletNode(ctx, 'light-signal', {
        outputChannelCount: [2],
        processorOptions: { lookahead: true }
      })
      signal = next
      next.port.onmessage = ({ data }) => {
        if (signal === next && data?.type === 'liveGain' && data.revision === gainRevision &&
          Number.isFinite(data.db) && data.db <= 0 && data.db >= -24 && Number.isFinite(data.seconds))
          gainMeter.publish({ db: data.db, seconds: data.seconds })
      }
      onProcessorFailure(next, () => {
        if (signal === next) bypass('failed')
      })
      next.port.postMessage(config)
      if (protectingMix) next.port.postMessage({ type: 'mixGuard', active: true })
      ddc.attach(post)
      if (signal !== next) return
      // 工作线程两端接通前保留直通路径。
      next.connect(analysis)
      limit.connect(next)
      linked = true
      limit.disconnect(analysis)
      refreshLatency()
      comp.ratio.value = 1
      limit.ratio.value = 1
      engine.state = 'active'
      listening.protect(true)
      impulse.configure(current, false)
    })
    .catch(() => bypass('unavailable'))
  function configure(p: Prefs, t: Track | undefined, reset = false, notes?: PlaybackNotes, running = true) {
    listening.configure(p, reset)
    const cinema = p.foliaDisplay.cinema
    room.configure(p.effectsOn && !p.mono && running && !!cinema?.enabled && cinema.spatial, reset || !running)
    ddc.configure(p)
    const fx = p.effectsOn ? p : sound
    const { db, source } = playbackGain(p, t, notes)
    const liveTarget = t && source === 'missing' && p.smartGain ? p.smartTarget : undefined
    if (reset || t?.id !== gainTrack || config.liveTarget !== liveTarget) {
      gainTrack = t?.id
      ++gainRevision
      gainMeter.publish()
    }
    current = fx
    if (signal && engine.state === 'active') impulse.configure(fx, reset)
    const { pitch, stereo, karaoke, taps, fir, limiter } = fx
    const viper = viperPlan(fx, ctx.sampleRate)
    padding = viper?.padding ?? 0
    if (signal && engine.state === 'active') refreshLatency()
    config = {
      gainRevision, liveTarget,
      pitch: fx.tape ? 0 : pitch,
      stereo,
      karaoke,
      tapeDrive: fx.tapeDrive,
      tapeCrush: fx.tapeCrush,
      tapeWow: running ? fx.tapeWow : 0,
      tapeNoise: running ? fx.tapeNoise : 0,
      running,
      limiter,
      taps: fir ? taps : null,
      // 关闭效果机架后仍可应用曲目和专辑校正。
      protect: !!(
        notes?.albumAnalysis?.target || (notes?.target && notes.measurement) ||
        fx.echo || fx.reverb || fx.replay || fx.parametric || fx.eq.some(Boolean) ||
        fx.fidelity || fx.subBass || fx.surround || fx.punch || fx.soundScene !== 'off' ||
        (fx.seatMode !== 'off' && !p.mono) ||
        (p.effectsOn && (p.earEnabled || p.deviceVoice !== 'flat'))
      ),
      viper,
      reset
    }
    config.threshold = fx.threshold
    config.ratio = fx.compress ? fx.ratio : 1
    post(config)
    filters.forEach((f, i) => {
      glide(ctx, f.frequency, Math.min(ctx.sampleRate / 2, fx.centers[i]))
      glide(ctx, f.Q, Math.max(0.01, fx.centers[i] / fx.widths[i]))
      glide(ctx, f.gain, fx.parametric ? fx.peaks[i] : 0)
    })
    gain.gain.setTargetAtTime(10 ** (db / 20), ctx.currentTime, 0.01)
    glide(ctx, comp.threshold, fx.threshold)
    if (engine.state !== 'active') comp.ratio.value = fx.compress ? fx.ratio : 1
    limit.ratio.value = limiter && engine.state !== 'active' ? 20 : 1
    space.configure(fx, reset)
  }
  return {
    ready, filters, configure,
    protectMix(active: boolean) {
      if (active === protectingMix) return
      protectingMix = active
      post({ type: 'mixGuard', active })
    },
    close: () => {
      if (closed) return
      closed = true
      ++gainRevision
      if (signal) {
        if (linked) limit.disconnect(signal)
        signal.port.onmessage = null
        signal.port.close()
        signal.disconnect()
        signal = undefined
      }
      listening.close()
      impulse.close()
      gainMeter.publish()
      room.close()
      ddc.close()
      space.close()
    },
    flush: () => {
      config.gainRevision = ++gainRevision
      gainMeter.publish()
      room.flush()
      space.flush()
      listening.flush()
      impulse.flush()
      post({ ...config, reset: true })
    }
  }
}
