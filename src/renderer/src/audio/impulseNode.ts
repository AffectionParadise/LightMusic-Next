import type { ViperSettings } from '../../../shared/viper'
import { loadImpulse, subscribeLibrary } from './impulseLibrary'

type Status = 'off' | 'loading' | 'ready' | 'failed'
let status: Status = 'off'
const listeners = new Set<() => void>()
export const impulseStatus = () => status
export function subscribeImpulse(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function report(value: Status) {
  status = value
  for (const fn of listeners) fn()
}

// ConvolverNode handles long IRs outside the sample loop. Leave dry audio
// connected until the selected kernel has been decoded at this context's rate.
export function impulseNode(ctx: AudioContext, input: AudioNode, output: AudioNode) {
  const dry = ctx.createGain()
  input.connect(dry).connect(output)
  let selected = '',
    mix = 0,
    sequence = 0
  // The reference driver adds a mirrored send without attenuating the
  // direct return. Keep both coefficients at 0.5 for a unity mono fold.
  const bus = ctx.createGain()
  bus.channelCountMode = 'explicit'
  bus.channelCount = 2
  const same = ctx.createGain(),
    opposite = ctx.createGain()
  const split = ctx.createChannelSplitter(2),
    swapped = ctx.createChannelMerger(2)
  bus.connect(same).connect(output)
  bus.connect(split)
  split.connect(swapped, 0, 1)
  split.connect(swapped, 1, 0)
  swapped.connect(opposite).connect(output)
  opposite.gain.value = 0
  let cross = 0,
    direct = 1
  let active: { convolver: ConvolverNode; wet: GainNode; buffer: AudioBuffer } | undefined
  function fade(param: AudioParam, value: number) {
    const now = ctx.currentTime
    const current = param.value
    param.cancelAndHoldAtTime(now)
    param.setValueAtTime(current, now)
    param.linearRampToValueAtTime(value, now + 0.015)
  }
  const retiring = new Set<() => void>()
  function discardTails() {
    for (const end of retiring) end()
    dry.gain.cancelScheduledValues(ctx.currentTime)
    dry.gain.setValueAtTime(1, ctx.currentTime)
  }
  function detach(immediate: boolean) {
    const old = active
    active = undefined
    if (!old) {
      if (immediate) discardTails()
      return
    }
    const disconnect = () => {
      input.disconnect(old.convolver)
      old.convolver.disconnect()
      old.wet.disconnect()
    }
    if (immediate || ctx.state !== 'running') {
      disconnect()
      discardTails()
    } else {
      fade(old.wet.gain, 0)
      fade(dry.gain, 1)
      const end = () => {
        clearTimeout(timer)
        retiring.delete(end)
        disconnect()
      }
      const timer = setTimeout(end, 40)
      retiring.add(end)
    }
  }
  function attach(buffer: AudioBuffer, immediate: boolean) {
    const convolver = ctx.createConvolver()
    convolver.normalize = false
    convolver.buffer = buffer
    const wet = ctx.createGain()
    wet.gain.value = immediate ? mix : 0
    input.connect(convolver).connect(wet).connect(bus)
    active = { convolver, wet, buffer }
    if (immediate) dry.gain.setValueAtTime(1 - mix, ctx.currentTime)
    else {
      fade(dry.gain, 1 - mix)
      fade(wet.gain, mix)
    }
    report('ready')
  }
  function flush() {
    if (!active) return discardTails()
    const { buffer } = active
    detach(true)
    attach(buffer, true)
  }
  function configure(p: ViperSettings & { mono: boolean }, reset: boolean) {
    const id = p.viperEnabled && p.viperWet ? p.viperImpulse : ''
    const prev = mix
    mix = p.viperWet / 100
    const next = p.mono ? 0.5 : p.viperIrCross / 100
    const own = p.viperReference && !p.mono ? 1 : 1 - next
    if (next !== cross || direct !== own || reset) {
      direct = own
      cross = next
      if (reset) {
        same.gain.cancelScheduledValues(ctx.currentTime)
        opposite.gain.cancelScheduledValues(ctx.currentTime)
        same.gain.setValueAtTime(direct, ctx.currentTime)
        opposite.gain.setValueAtTime(cross, ctx.currentTime)
      } else {
        fade(same.gain, direct)
        fade(opposite.gain, cross)
      }
    }
    if (id === selected) {
      if (reset) flush()
      else if (active) {
        if (prev !== mix) {
          fade(dry.gain, 1 - mix)
          fade(active.wet.gain, mix)
        }
      }
      return
    }
    select(id, reset)
  }
  function select(id: string, reset: boolean) {
    selected = id
    const ticket = ++sequence
    detach(reset)
    report(id ? 'loading' : 'off')
    if (!id) return
    void loadImpulse(ctx, id)
      .then((buffer) => {
        if (ticket === sequence && ctx.state !== 'closed') attach(buffer, false)
      })
      .catch(() => {
        if (ticket === sequence) {
          detach(true)
          report('failed')
        }
      })
  }
  const stop = subscribeLibrary((id, exists) => {
    if (id !== selected) return
    if (!exists) {
      sequence++
      detach(false)
      report('failed')
    } else if (!active) select(id, false)
  })
  function cleanup() {
    if (ctx.state !== 'closed') return
    sequence++
    stop()
    detach(true)
    ctx.removeEventListener('statechange', cleanup)
  }
  ctx.addEventListener('statechange', cleanup)
  return { configure, flush }
}
