import { mixFrame, type MixDecision } from '../../../core/autoMix'
import { clamp } from '../../../core/mixAnalysis'
import type { Prefs } from '../../../shared/model'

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
  done: (failed: boolean) => void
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
  function route(deck: Deck) {
    const eq = ctx.createBiquadFilter()
    eq.type = filtered ? 'highpass' : 'lowshelf'
    eq.frequency.value = filtered ? 15 : 180
    eq.Q.value = -3
    eq.gain.value = 0
    deck.input.disconnect()
    deck.volume.disconnect()
    deck.input.connect(eq).connect(deck.volume).connect(bus)
    return eq
  }
  const a = route(old),
    b = route(next)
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
  let timer = 0,
    closed = false,
    requested = false,
    promoted = false,
    restoring = -1,
    requestTime = 0
  let stalledSince = -1,
    previousTime = -1
  const before = old.el,
    after = next.el
  const set = (v: AudioParam, target: number) => v.setTargetAtTime(target, ctx.currentTime, 0.015)
  const speed = (el: HTMLMediaElement, v: number) => {
    if (Math.abs(el.playbackRate - v) > 0.0005) el.playbackRate = v
  }
  function reset(deck: Deck, gain: number) {
    deck.input.disconnect()
    deck.volume.disconnect()
    deck.input.connect(deck.volume).connect(output)
    deck.volume.gain.cancelScheduledValues(ctx.currentTime)
    deck.volume.gain.setValueAtTime(gain, ctx.currentTime)
    deck.el.playbackRate = deck.el.defaultPlaybackRate
  }
  function stop() {
    if (closed) return
    closed = true
    clearInterval(timer)
    bus.disconnect()
    limit.disconnect()
    wet.disconnect()
    reset(old, promoted ? 0 : 1)
    reset(next, promoted ? 1 : 0)
    if (!promoted) after.pause()
  }
  function finish(failed = false) {
    if (closed) return
    stop()
    done(failed)
  }
  const restoreSeconds = plan.glide ? 0 : Math.min(20, Math.abs(plan.rate - 1) * 150)
  function update() {
    if (closed) return
    if (after.error || after.ended || after.paused || after.readyState < 2 || after.seeking)
      return finish(true)
    if (!promoted && !before.ended && (before.paused || before.seeking || before.readyState < 2))
      return finish(true)
    const elapsed = before.currentTime - plan.exit
    const t = before.ended || restoring >= 0 ? 1 : clamp(elapsed / plan.seconds, 0, 1)
    // Do not switch title and progress while B's pickup is still silent.
    const handover = 0.5 * (plan.seconds + (plan.lead ?? 0))
    if ((before.ended || elapsed >= handover) && !requested) {
      requested = true
      requestTime = ctx.currentTime
      advance()
    }
    if (requested && !promoted && ctx.currentTime - requestTime > 0.8) return finish(true)
    if (t >= 1 && promoted) {
      if (restoring < 0) {
        restoring = ctx.currentTime
        before.pause()
        set(old.volume.gain, 0)
        set(wet.gain, 0)
        set(b.gain, 0)
        set(b.frequency, filtered ? 15 : 180)
      }
      const dt = ctx.currentTime - restoring
      const x = clamp(dt / Math.max(0.01, restoreSeconds), 0, 1)
      speed(after, 1 + (plan.glide ? 0 : plan.rate - 1) * (1 - x * x * (3 - 2 * x)))
      set(next.volume.gain, 1 + (plan.gain - 1) * Math.max(0, 1 - dt / plan.release))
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
    const drift = after.currentTime - plan.entry - elapsed * plan.rate
    // A delayed play() can leave a constant phase offset even when both
    // streams are healthy. Never rewind an audible deck just to chase phase.
    if (after.currentTime === previousTime && !promoted) {
      if (stalledSince < 0) stalledSince = ctx.currentTime
      if (ctx.currentTime - stalledSince > 0.35) return finish(true)
    } else stalledSince = -1
    previousTime = after.currentTime
    speed(before, f.a)
    const correction =
      tempo && p.mixStretch && Math.abs(drift) > 0.012 ? clamp(-drift * 0.65, -0.018, 0.018) : 0
    speed(after, clamp(f.b + correction, 1 - p.mixDeviation / 100, 1 + p.mixDeviation / 100))
    set(old.volume.gain, f.out)
    set(next.volume.gain, f.into)
    if (p.mixBass && tempo) {
      const lead = plan.lead ?? 0
      const swap = clamp((elapsed - lead - plan.pivot * (plan.seconds - lead)) / 0.26 + 0.5, 0, 1)
      if (filtered) {
        const fade = clamp((elapsed - lead) / (plan.seconds - lead), 0, 1)
        set(a.frequency, 15 * 60 ** fade)
        set(b.frequency, 15 * 30 ** (1 - fade))
      } else {
        set(a.gain, -24 * swap)
        set(b.gain, -24 * (1 - swap))
      }
    }
    if (p.mixTail)
      set(wet.gain, (filtered ? 0.24 : 0.36) * Math.sin(Math.PI * clamp((t - 0.42) / 0.58, 0, 1)))
  }
  before.preservesPitch = after.preservesPitch = true
  after.playbackRate = plan.rate
  const deadline = window.setTimeout(() => finish(true), 650)
  void after.play().then(
    () => {
      clearTimeout(deadline)
      if (closed) return
      timer = window.setInterval(update, 16)
      update()
    },
    () => {
      clearTimeout(deadline)
      finish(true)
    }
  )
  return {
    stop: () => {
      clearTimeout(deadline)
      stop()
    },
    promote() {
      promoted = true
    },
    active: () => !promoted
  }
}
