import type { NeuralPair } from './htdemucs/filters'
import processorURL from './stemProcessor.js?url&no-inline'
import { deckClock, mixAutomation, phaseCorrection, releaseGain } from './mixAutomation'
import { mixEvents, type MixPlayback } from './mixEvents'
import { mixFrame, type MixDecision } from '../../../core/autoMix'
import { clamp } from '../../../core/mixAnalysis'
import type { Prefs } from '../../../shared/model'

const installed = new WeakMap<AudioContext, boolean>()
export function prepareStems(ctx: AudioContext) {
  if (!ctx.audioWorklet || installed.has(ctx)) return
  installed.set(ctx, false)
  void ctx.audioWorklet.addModule(processorURL).then(
    () => installed.set(ctx, true),
    () => installed.delete(ctx)
  )
}
export function makeDeck(ctx: AudioContext, el: HTMLVideoElement, output: AudioNode, gain: number) {
  const input = ctx.createMediaElementSource(el),
    volume = ctx.createGain()
  volume.gain.value = gain
  input.connect(volume).connect(output)
  return { el, volume, input }
}
type Deck = ReturnType<typeof makeDeck>

// Insert the blend bus only while both decks are in use. In every other
// mode the original signal path stays bit-for-bit free of mix processing.
export function smartBlend(
  ctx: AudioContext,
  output: AudioNode,
  old: Deck,
  next: Deck,
  plan: MixDecision,
  p: Prefs,
  advance: () => void,
  done: (failed: boolean) => void,
  protect: (active: boolean) => void,
  filters?: NeuralPair,
  observe?: (progress: number, incoming: number) => void
) {
  const bus = ctx.createGain(),
    limit = ctx.createWaveShaper()
  bus.gain.value = 0.25
  const curve = new Float32Array(4097)
  for (let i = 0; i < curve.length; i++) {
    const x = i / 512 - 4
    curve[i] =
      Math.abs(x) < 0.94 ? x : Math.sign(x) * (0.94 + 0.055 * Math.tanh((Math.abs(x) - 0.94) / 0.055))
  }
  limit.curve = curve
  bus.connect(limit).connect(output)
  const filtered = plan.kind === 'bars' || plan.kind === 'beats'
  const tempo = filtered || plan.kind === 'beat'
  const stems: AudioWorkletNode[] = []
  let separation = !!(plan.stems && p.mixStems && installed.get(ctx))
  if (separation) {
    try {
      for (const side of [0, 1])
        stems.push(
          new AudioWorkletNode(ctx, 'light-stems', {
            outputChannelCount: [2],
            processorOptions: {
              side,
              stems: plan.stems,
              neural: filters?.[side],
              seconds: plan.seconds,
              lead: plan.lead || 0,
              pivot: plan.pivot,
              beat: plan.beat,
              roll: tempo && !side ? p.mixRoll : 0,
              bass: p.mixBass && !tempo
            }
          })
        )
    } catch {
      for (const node of stems.splice(0)) node.port.close()
      separation = false
    }
  }
  const fallback = () => {
    if (!separation || closed) return
    separation = false
    for (const [i, node] of stems.entries()) {
      node.disconnect()
      const deck = i ? next : old
      deck.input.disconnect()
      deck.input.connect(i ? b : a)
    }
    mixEvents.set('worklet')
  }
  function route(deck: Deck, index: number) {
    const eq = ctx.createBiquadFilter()
    eq.type = filtered ? 'highpass' : 'lowshelf'
    eq.frequency.value = filtered ? 15 : 180
    eq.Q.value = -3
    eq.gain.value = 0
    deck.input.disconnect()
    deck.volume.disconnect()
    if (separation) {
      const node = stems[index]
      node.onprocessorerror = fallback
      deck.input.connect(node).connect(eq)
    } else deck.input.connect(eq)
    eq.connect(deck.volume).connect(bus)
    return eq
  }
  const a = route(old, 0),
    b = route(next, 1)
  const wet = ctx.createGain()
  wet.gain.value = 0
  if (p.mixTail && (filtered || plan.kind === 'reverb')) {
    const send = ctx.createBiquadFilter()
    send.type = 'highpass'
    send.frequency.value = 300
    a.connect(send).connect(wet)
    if (filtered) {
      const delay = ctx.createDelay(2),
        feedback = ctx.createGain()
      delay.delayTime.value = clamp(plan.beat * 0.75, 0.16, 0.8)
      feedback.gain.value = 0.38
      wet.connect(delay).connect(feedback).connect(delay)
      delay.connect(bus)
    } else {
      const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3.5), ctx.sampleRate)
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch)
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
      }
      const convolver = ctx.createConvolver()
      convolver.buffer = impulse
      wet.connect(convolver).connect(bus)
    }
  }
  const automation = mixAutomation(
    plan,
    [
      old.volume.gain,
      next.volume.gain,
      wet.gain,
      p.mixBass && tempo ? (filtered ? a.frequency : a.gain) : undefined,
      p.mixBass && tempo ? (filtered ? b.frequency : b.gain) : undefined,
      ...stems.map((n) => n.parameters.get('progress'))
    ],
    filtered,
    p.mixBass && tempo,
    p.mixTail
  )
  const clockA = deckClock(),
    clockB = deckClock()
  let timer = 0,
    closed = false,
    requested = false,
    promoted = false,
    restoring = -1,
    requestTime = 0
  let stalledSince = -1,
    previousTime = -1,
    correction = 0,
    priorTime = -1
  const before = old.el,
    after = next.el
  const set = (v: AudioParam, target: number) => v.setTargetAtTime(target, ctx.currentTime, 0.015)
  const speed = (el: HTMLMediaElement, v: number) => {
    // Repeated tiny writes reset portions of Chromium's time stretcher.
    if (Math.abs(el.playbackRate - v) > (v === 1 ? 0.0001 : 0.002)) el.playbackRate = v
  }
  function reset(deck: Deck, gain: number) {
    deck.input.disconnect()
    deck.volume.disconnect()
    deck.input.connect(deck.volume).connect(output)
    if (gain === 0) deck.volume.gain.setValueAtTime(0, ctx.currentTime)
    else deck.volume.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.012)
    deck.el.playbackRate = deck.el.defaultPlaybackRate
  }
  function stop() {
    if (closed) return
    closed = true
    clearInterval(timer)
    protect(false)
    automation.hold(ctx.currentTime)
    for (const node of stems) {
      node.onprocessorerror = null
      node.disconnect()
      node.port.postMessage('stop')
      node.port.close()
    }
    bus.disconnect()
    limit.disconnect()
    wet.disconnect()
    reset(old, promoted ? 0 : 1)
    reset(next, promoted ? 1 : 0)
    if (!promoted) after.pause()
  }
  function finish(reason?: MixPlayback) {
    if (closed) return
    if (reason) mixEvents.set(reason)
    stop()
    done(!!reason)
  }
  const restoreSeconds = plan.glide ? 0 : Math.min(20, Math.abs(plan.rate - 1) * 150)
  function update() {
    if (closed) return
    if (after.error || after.ended || after.paused || after.readyState < 2 || after.seeking)
      return finish('decode')
    if (!promoted && !before.ended && (before.paused || before.seeking || before.readyState < 2))
      return finish('cancelled')
    const now = ctx.currentTime
    const elapsed = clockA(now, before.currentTime, before.playbackRate) - plan.exit
    const incoming = clockB(now, after.currentTime, after.playbackRate)
    const t = before.ended || restoring >= 0 ? 1 : clamp(elapsed / plan.seconds, 0, 1)
    // Do not switch title and progress while B's pickup is still silent.
    const handover = 0.5 * (plan.seconds + (plan.lead ?? 0))
    if ((before.ended || elapsed >= handover) && !requested) {
      requested = true
      requestTime = ctx.currentTime
      advance()
    }
    if (requested && !promoted && ctx.currentTime - requestTime > 0.8) return finish('unconfirmed')
    if (t >= 1 && promoted) {
      if (restoring < 0) {
        restoring = ctx.currentTime
        automation.hold(restoring)
        for (const node of stems) node.parameters.get('progress')?.setValueAtTime(1, restoring)
        before.pause()
        set(old.volume.gain, 0)
        set(wet.gain, 0)
        set(b.gain, 0)
        set(b.frequency, filtered ? 15 : 180)
      }
      const dt = ctx.currentTime - restoring
      const x = clamp(dt / Math.max(0.01, restoreSeconds), 0, 1)
      speed(after, 1 + (plan.glide ? 0 : plan.rate - 1) * (1 - x * x * (3 - 2 * x)))
      set(next.volume.gain, releaseGain(plan.gain, dt / plan.release))
      if (
        dt >=
        Math.max(
          restoreSeconds,
          plan.gain === 1 ? 0.12 : plan.release,
          p.mixTail && (filtered || plan.kind === 'reverb') ? 3.5 : 0
        )
      )
        finish()
      return
    }
    const f = mixFrame(plan, t)
    const drift = incoming - plan.entry - elapsed * plan.rate
    // A delayed play() can leave a constant phase offset even when both
    // streams are healthy. Never rewind an audible deck just to chase phase.
    if (after.currentTime === previousTime && !promoted) {
      if (stalledSince < 0) stalledSince = ctx.currentTime
      if (ctx.currentTime - stalledSince > 0.35) return finish('stalled')
    } else stalledSince = -1
    previousTime = after.currentTime
    speed(before, f.a)
    const target =
      elapsed > 0 && tempo && p.mixStretch
        ? phaseCorrection(drift, plan.seconds - elapsed, plan.rate === 1)
        : 0
    const step = clamp(priorTime < 0 ? 0.016 : now - priorTime, 0, 0.05) * 0.16
    priorTime = now
    correction += clamp(target - correction, -step, step)
    speed(after, clamp(f.b + correction, 1 - p.mixDeviation / 100, 1 + p.mixDeviation / 100))
    automation.schedule(now, elapsed, f.a)
    if (!promoted) observe?.(t, incoming)
  }
  before.preservesPitch = after.preservesPitch = true
  after.playbackRate = plan.rate
  const deadline = window.setTimeout(() => finish('start'), 650)
  void after.play().then(
    () => {
      clearTimeout(deadline)
      if (closed) return
      mixEvents.set(
        separation
          ? filters
            ? 'neural'
            : plan.stems?.every((s) => /[0-9a-f]{9}/.test(s))
              ? 'mdx'
              : 'stems'
          : plan.stems
            ? 'worklet'
            : 'plain'
      )
      const begin = () => {
        if (closed) return
        protect(true)
        timer = window.setInterval(update, 16)
        update()
      }
      const target = plan.entry + (before.currentTime - plan.exit) * plan.rate
      // A slow play() may start a fraction of a beat late. Reposition once,
      // only under mute and with explicit intro trimming or verified silence.
      if (
        tempo &&
        target - after.currentTime > 0.065 &&
        target < plan.entry + plan.seconds * plan.rate * 0.25 &&
        (p.mixSkipIntro || target <= plan.entry + (plan.lead ?? 0) * plan.rate)
      ) {
        const until = ctx.currentTime + 0.18
        after.currentTime = target
        timer = window.setInterval(() => {
          if (after.seeking || after.readyState < 2) {
            if (ctx.currentTime >= until) finish('start')
            return
          }
          clearInterval(timer)
          begin()
        }, 5)
      } else begin()
    },
    () => {
      clearTimeout(deadline)
      finish('decode')
    }
  )
  return {
    stop: () => {
      if (!closed && !promoted) mixEvents.set('cancelled')
      clearTimeout(deadline)
      stop()
    },
    promote() {
      promoted = true
    },
    active: () => !promoted
  }
}
