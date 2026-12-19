import type { sound } from '../../../shared/effects'

// In Electron the onprocessorerror property can handle "error" while the
// named "processorerror" event reaches only explicit listeners. Handle both
// once so a late notification cannot detach a replacement node.
export function onProcessorFailure(node: AudioWorkletNode, recover: () => void) {
  function fail() {
    node.removeEventListener('processorerror', fail)
    node.removeEventListener('error', fail)
    recover()
  }
  node.addEventListener('processorerror', fail)
  node.addEventListener('error', fail)
}

const targets = new WeakMap<AudioParam, number>()

// Repeated state notifications must not restart a ramp. Hold the actual
// interpolated value when a slider reverses direction part-way through it.
export function glide(ctx: AudioContext, param: AudioParam, value: number, seconds = 0.018) {
  const previous = targets.get(param)
  if (previous === value) return
  targets.set(param, value)
  if (previous === undefined) {
    param.value = value
    return
  }
  const now = ctx.currentTime
  const current = param.value
  param.cancelAndHoldAtTime(now)
  // An ended ramp still has a point in the timeline. Anchor the next
  // ramp at "now" or Web Audio interpolates from that old end time.
  param.setValueAtTime(current, now)
  param.linearRampToValueAtTime(value, now + seconds)
}

export function stereoInput(ctx: AudioContext, input: AudioNode, pan: StereoPannerNode) {
  const stereo = ctx.createGain()
  const mono = ctx.createGain()
  mono.channelCount = 1
  mono.channelCountMode = 'explicit'
  mono.gain.value = 0
  pan.channelCount = 2
  pan.channelCountMode = 'explicit'
  input.connect(stereo).connect(pan)
  input.connect(mono).connect(pan)
  return (fx: typeof sound) => {
    glide(ctx, stereo.gain, fx.mono ? 0 : 1)
    glide(ctx, mono.gain, fx.mono ? 1 : 0)
    glide(ctx, pan.pan, fx.pan)
  }
}

// Keep delay times fixed inside a feedback loop. Crossfade wet paths when
// the user changes room size or delay instead of pitching the buffered audio.
export function spatialBus(ctx: AudioContext, input: AudioNode, output: AudioNode) {
  function create(seconds: number) {
    const send = ctx.createGain()
    const delay = ctx.createDelay()
    const feedback = ctx.createGain()
    const wet = ctx.createGain()
    delay.delayTime.value = seconds
    glide(ctx, wet.gain, 0)
    // A return ramp alone can finish before the very first delayed
    // sample arrives. Fade in the signal written into the delay as well.
    glide(ctx, send.gain, 0)
    glide(ctx, send.gain, 1)
    input.connect(send).connect(delay)
    delay.connect(feedback).connect(delay)
    delay.connect(wet).connect(output)
    return {
      seconds,
      adjust(level: number, loop: number) {
        glide(ctx, feedback.gain, Math.min(0.65, Math.max(0, loop / 100)))
        glide(ctx, wet.gain, level)
      },
      close() {
        input.disconnect(send)
        send.disconnect()
        delay.disconnect()
        feedback.disconnect()
        wet.disconnect()
      }
    }
  }
  type Line = ReturnType<typeof create>
  const lines = new Map<number, Line>()
  const retiring = new Map<Line, number>()
  function set(index: number, seconds: number, level: number, loop: number) {
    let line = lines.get(index)
    if (line && (!level || line.seconds !== seconds)) {
      const old = line
      old.adjust(0, 0)
      retiring.set(
        old,
        window.setTimeout(() => {
          old.close()
          retiring.delete(old)
        }, 55)
      )
      lines.delete(index)
      line = undefined
    }
    if (!level) return
    if (!line) {
      line = create(seconds)
      lines.set(index, line)
    }
    line.adjust(level, loop)
  }
  function close() {
    for (const [line, timer] of retiring) {
      clearTimeout(timer)
      line.close()
    }
    retiring.clear()
    for (const line of lines.values()) line.close()
    lines.clear()
  }
  const reflections = [0.023, 0.031, 0.037, 0.043]
  let last: typeof sound | undefined
  function configure(fx: typeof sound, reset: boolean) {
    last = fx
    if (reset) close()
    set(0, fx.echoDelay / 1000, fx.echo, fx.echoFeedback)
    reflections.forEach((time, i) => set(i + 1, (time * fx.room) / 45, fx.reverb / 300, fx.reverbFeedback))
  }
  return { configure, close, flush: () => last && configure(last, true) }
}
