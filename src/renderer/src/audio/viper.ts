import { dynamicModels, roomAreas, roomWidths, type ViperSettings } from '../../../shared/viper'

// Normalized biquad coefficients [b0, b1, b2, a1, a2]. Calculate at the actual
// processing rate, not the source rate or a requested output device rate.
function tone(
  rate: number,
  hz: number,
  db: number,
  shape: 'low' | 'high' | 'bell',
  q = hz < 500 ? 1.05 : 0.8
) {
  const angle = (2 * Math.PI * Math.min(hz, rate * 0.42)) / rate
  const a = 10 ** (db / 40)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  if (shape === 'bell') {
    const alpha = sin / (2 * q)
    const d = 1 + alpha / a
    return [(1 + alpha * a) / d, (-2 * cos) / d, (1 - alpha * a) / d, (-2 * cos) / d, (1 - alpha / a) / d]
  }
  const sign = shape === 'low' ? 1 : -1
  const root = Math.sqrt(2 * a) * sin
  const plus = a + 1
  const minus = (a - 1) * sign
  const d = plus + minus * cos + root
  return [
    (a * (plus - minus * cos + root)) / d,
    (2 * a * (minus - plus * cos)) / d,
    (a * (plus - minus * cos - root)) / d,
    (-2 * (minus + plus * cos)) / d,
    (plus + minus * cos - root) / d
  ]
}

export type ViperTone = Pick<
  ViperSettings,
  'viperBass' | 'viperBassMode' | 'viperBassHz' | 'viperClarity' | 'viperClarityMode'
>

// The response preview uses these same filters even when processing is bypassed.
export function viperFilters(p: ViperTone, rate: number) {
  const { viperBassMode: bass, viperClarityMode: clarity } = p
  const sub = bass === 'subwoofer'
  const bassGain = bass === 'harmonic' ? 0.5 : bass === 'pure' ? 0.72 : 1
  const voice = clarity === 'vocal'
  const detail = clarity === 'xhifi'
  const air = clarity === 'ozone'
  return {
    bass: tone(
      rate,
      sub ? Math.max(32, p.viperBassHz * 0.72) : p.viperBassHz,
      p.viperBass * bassGain,
      sub || bass === 'punch' ? 'bell' : 'low'
    ),
    clarity: tone(
      rate,
      voice ? 2700 : detail ? 4200 : air ? 6800 : clarity === 'air' ? 8200 : 3700,
      p.viperClarity * (detail ? 0.5 : air ? 0.75 : 1),
      voice || detail ? 'bell' : 'high'
    )
  }
}

// The optional graphic EQ gets its own state. Crossfade whole banks on
// edits, so moving a pole never interpolates an unstable denominator.
function voicing(p: ViperSettings, rate: number) {
  const c: number[] = []
  // Match the public EqualizerSurface preview: first level as broadband
  // gain, then relative high shelves. A uniform curve stays perfectly flat.
  const gain = p.viperEq ? 10 ** (p.viperBands[0] / 20) : 1
  if (p.viperEq) {
    for (let i = 1; i < p.viperBands.length; i++) {
      const delta = p.viperBands[i] - p.viperBands[i - 1]
      const hz = 31.25 * 2 ** i
      if (delta && hz < rate / 2) c.push(...tone(rate, hz, delta, 'high'))
    }
  }
  if (p.viperSpeaker) {
    const t = Math.tan((Math.PI * p.viperSpeakerLow) / rate)
    const a = 1 / (1 + Math.SQRT2 * t + t * t)
    c.push(a, -2 * a, a, 2 * (t * t - 1) * a, (1 - Math.SQRT2 * t + t * t) * a)
    c.push(...tone(rate, p.viperSpeakerHigh, -2.5, 'high'))
  }
  return c.length || gain !== 1 ? { key: gain + ':' + c.join(','), gain, coefficients: c } : null
}

function roomPlan(p: ViperSettings, rate: number, mono: boolean) {
  if (!p.viperVerb) return null
  const area = roomAreas[Math.round(p.viperArea)],
    width = roomWidths[Math.round(p.viperRoomWidth)]
  // Derive the mean path length and the early arrival spread separately.
  // None of the tank return gains can reach unity.
  const scale = 0.01 + Math.sqrt(area) / 540
  const spread = width / 36
  const delays = [0.73, 0.93 + 0.08 * spread, 1.11, 1.27 + 0.16 * spread].map((f) =>
    Math.round(rate * scale * f)
  )
  const damping =
    1 - Math.exp((-2 * Math.PI * Math.min(rate * 0.45, 16000 * 0.045 ** (p.viperDamping / 100))) / rate)
  return {
    delays,
    damping,
    feedback: 0.54 + 0.29 * Math.sqrt(area / 1200),
    width: mono ? 0 : 0.48 + spread * 0.52,
    wet: p.viperReverbWet / 100,
    dry: p.viperDry / 100
  }
}

export function viperPlan(p: ViperSettings & { mono: boolean }, rate: number) {
  if (!p.viperEnabled) return null
  const spatial = (x: number) => (p.mono ? 0 : x)
  const rooms: Record<string, number> = { near: 0.2, studio: 0.38, stage: 0.55, hall: 0.7, cinema: 1 }
  const room = spatial(p.viperSpeaker ? 0 : rooms[p.viperRoom] || 0)
  const cross = spatial(p.viperSpeaker ? 0 : p.viperCrossfeed * 0.003)
  const balance = spatial(p.viperBalance / 100)
  const bank = voicing(p, rate)
  const verb = roomPlan(p, rate, p.mono)
  const width = spatial(p.viperSurround * 0.004)
  // The nine panel positions pair widths 120…200 with depths 200…800.
  // Keep continuous control below the first pair, down to true bypass.
  const field = spatial(p.viperField / 100)
  const depth = field < 0.2 ? field * 1.25 : (50 + field * 750) / 800
  const center = spatial(p.viperCenter)
  const monoBass = spatial(p.viperMonoBass / 100)
  if (!(
    bank ||
    verb ||
    balance ||
    p.viperBass ||
    p.viperClarity ||
    p.viperTube ||
    p.viperTrim ||
    width ||
    cross ||
    p.viperAnalog ||
    p.viperExciter ||
    field ||
    center ||
    monoBass ||
    room ||
    p.viperDynamic ||
    p.viperAgc ||
    p.viperFet ||
    p.viperCeiling ||
    (p.viperImpulse && p.viperWet)
  ))
    return null

  const pole = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate)
  const time = (ms: number) => 1 - Math.exp(-1000 / (ms * rate))
  const linear = (db: number) => 10 ** (db / 20)
  const monitor = p.viperMonitor
  const model = dynamicModels.find((m) => m.id === monitor)?.values
  const agc = p.viperAgc / 100
  const knee = p.viperAutoKnee ? Math.min(18, 3 + 3 * Math.log2(p.viperRatio)) : p.viperKnee
  const makeup = p.viperAutoGain
    ? agc
      ? 0
      : Math.min(6, -p.viperThreshold * (1 - 1 / p.viperRatio) * 0.35)
    : p.viperMakeup
  return {
    ...viperFilters(p, rate),
    bank,
    verb,
    balance,
    knee,
    hysteresis: p.viperKneeGain ? 1 - time(p.viperKneeGain / 2) : 0,
    makeup: linear(p.viperFet ? makeup : 0),
    crest: linear(p.viperCrest),
    adapt: p.viperAdapt / p.viperRelease,
    autoAttack: Number(p.viperAutoAttack),
    autoRelease: Number(p.viperAutoRelease),
    bassPole: pole(p.viperBassHz),
    harmonics: p.viperBassMode === 'harmonic' ? p.viperBass / 12 : 0,
    pure: p.viperBassMode === 'pure' ? p.viperBass / 12 : 0,
    detail: p.viperClarityMode === 'xhifi' ? p.viperClarity / 8 : 0,
    exciter: p.viperExciter / 100,
    ozone: p.viperClarityMode === 'ozone' ? p.viperClarity / 16 : 0,
    tube: p.viperTube / 100,
    analog: p.viperAnalog / 100,
    cross,
    width,
    field,
    depth,
    room,
    monoBass,
    center: linear(center) - 1,
    delay: (p.viperDelay * rate) / 1000,
    // Interpret the six profile values as two spectral splits, two
    // detector times and two dynamic weights. The legacy three choices
    // retain their response for existing saved profiles.
    dynamicPole: pole(model?.[0] ?? (monitor === 'speaker' ? 150 : monitor === 'phones' ? 75 : 110)),
    dynamicHigh: pole(model?.[1] ?? 6000),
    dynamicAttack: time(model ? model[2] * 0.2 : 5),
    dynamicRelease: time(model ? model[3] * 2 : 140),
    dynamic:
      p.viperDynamic *
      (model
        ? 0.006 + model[4] * 0.0002
        : monitor === 'speaker'
          ? 0.008
          : monitor === 'phones'
            ? 0.012
            : 0.01),
    dynamicAir: model ? (p.viperDynamic * model[5]) / 16000 : 0,
    agc,
    rise: time(1250 - 1050 * agc),
    fall: time(65 - 55 * agc),
    maxGain: p.viperMaxGain,
    target: linear(p.viperTarget),
    compression: p.viperFet ? 1 - 1 / p.viperRatio : 0,
    threshold: p.viperThreshold,
    attack: time(p.viperAttack),
    release: time(p.viperRelease),
    ceiling: linear(p.viperCeiling),
    trim: linear(p.viperTrim)
  }
}
