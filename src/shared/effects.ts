import { sceneDefaults, seatDefaults } from './listening'
import { viperDefaults, viperLimits } from './viper'

export const sound = {
  ...sceneDefaults,
  ...seatDefaults,
  ...viperDefaults,
  effectsOn: true,
  pitch: 0,
  stereo: 0,
  karaoke: 0,
  tapeDrive: 0,
  tapeCrush: 0,
  tapeWow: 0,
  tapeNoise: 0,
  echoDelay: 300,
  echoFeedback: 25,
  reverb: 0,
  room: 45,
  reverbFeedback: 36,
  replay: false,
  albumGain: true,
  smartGain: false,
  smartTarget: -14,
  threshold: -18,
  ratio: 2.5,
  limiter: false,
  parametric: false,
  peaks: [0, 0, 0, 0, 0],
  centers: [80, 250, 1000, 4000, 12000],
  widths: [80, 200, 800, 2500, 6000],
  fir: false,
  firLatency: 0,
  taps: [1],
  fade: 0,
  autoRate: true,
  rate: 44100,
  eq: Array<number>(10).fill(0),
  pan: 0,
  high: 20,
  low: 20000,
  echo: 0,
  compress: false,
  mono: false,
  tape: false
}
// Changing recordings should not reset ReplayGain, routing, fade preferences or the effects master switch.
export function resetTrackEffects(p: typeof sound) {
  const { replay, albumGain, smartGain, smartTarget, autoRate, rate, fade, effectsOn } = p
  Object.assign(p, sound, { replay, albumGain, smartGain, smartTarget, autoRate, rate, fade, effectsOn })
}
export const limits: Partial<Record<keyof typeof sound, [number, number]>> = {
  ...viperLimits,
  firLatency: [0, 256],
  pitch: [-12, 12],
  tapeDrive: [0,100],
  tapeCrush: [0,100],
  tapeWow: [0,100],
  tapeNoise: [0,100],
  echoDelay: [200, 900],
  echoFeedback: [0, 65],
  reverb: [0, 45],
  room: [18, 95],
  reverbFeedback: [0, 65],
  smartTarget: [-23, -10],
  threshold: [-36, -3],
  ratio: [1, 8],
  fade: [0, 5000],
  rate: [8000, 192000]
}
export const curves = {
  earCurve: [12, -4, 4],
  eq: [10, -12, 12],
  viperBands: [10, -12, 12],
  peaks: [5, -12, 12],
  centers: [5, 20, 20000],
  widths: [5, 10, 20000],
  taps: [0, -8, 8]
}
export type CurveName = keyof typeof curves
export function validCurve(k: CurveName, a: unknown): a is number[] {
  const [length, min, max] = curves[k]
  return (
    Array.isArray(a) &&
    a.length > 0 &&
    a.length <= 257 &&
    (!length || length === a.length) &&
    a.every((x) => Number.isFinite(x) && x >= min && x <= max)
  )
}
export function legacyEffects(saved: Record<string, unknown>, target: Record<string, unknown>) {
  const param = saved.parameters as Record<string, unknown> | undefined,
    eq = saved.equalizer as Record<string, unknown> | undefined
  if (param && typeof param === 'object') {
    const keys: Record<string, string> = {
      ENABLED: 'effectsOn',
      PITCH: 'pitch',
      TAPE: 'tape',
      MONO: 'mono',
      STEREO: 'stereo',
      KARAOKE: 'karaoke',
      ECHO: 'echo',
      ECHO_DELAY: 'echoDelay',
      ECHO_FEEDBACK: 'echoFeedback',
      REVERB: 'reverb',
      REVERB_ROOM: 'room',
      REVERB_FEEDBACK: 'reverbFeedback',
      REPLAY_GAIN: 'replay',
      ALBUM_GAIN: 'albumGain',
      COMPRESSOR: 'compress',
      LIMITER: 'limiter',
      RATIO: 'ratio',
      THRESHOLD: 'threshold',
      BALANCE: 'pan',
      FIR: 'fir'
    }
    for (const [k, name] of Object.entries(keys)) {
      const x = param[k]
      if (typeof x !== 'number' || !Number.isFinite(x)) continue
      target[name] =
        typeof sound[name as keyof typeof sound] === 'boolean'
          ? !!x
          : ['ECHO', 'BALANCE', 'RATIO'].includes(k)
            ? x / 100
            : x
    }
    if (param.HIGH_PASS) target.high = param.HIGH_PASS_HZ
    if (param.LOW_PASS) target.low = param.LOW_PASS_HZ
  }
  if (eq && typeof eq === 'object') {
    target.parametric = eq.parametric === true
    for (const [k, field] of Object.entries({
      eq: 'gains',
      peaks: 'parametricGains',
      centers: 'frequencies',
      widths: 'bandwidths'
    })) {
      if (validCurve(k as CurveName, eq[field])) target[k] = eq[field]
    }
  }
  if (validCurve('taps', saved.fir)) {
    target.taps = saved.fir
    const n=Number(saved.firLatency)
    target.firLatency=Number.isInteger(n) && n>=0 && n<saved.fir.length ? n : 0
  }
}
