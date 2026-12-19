import { dynamicModels, roomAreas, roomWidths, type ViperSettings } from '../../../shared/viper'
import headphoneModel from './headphoneModel.json' with { type: 'json' }

// Normalized biquad coefficients [b0, b1, b2, a1, a2]. Calculate at the actual
// processing rate, not the source rate or a requested output device rate.
function tone(
  rate: number,
  hz: number,
  db: number,
  shape: 'low' | 'high' | 'bell',
  q = hz < 500 ? 1.05 : 0.8,
  shelfSlope = 1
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
  const root = Math.sqrt(2 * a) * sin * shelfSlope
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
  'viperReference' | 'viperBass' | 'viperBassMode' | 'viperBassHz' | 'viperClarity' | 'viperClarityMode'
>

// The response preview uses these same filters even when processing is bypassed.
export function viperFilters(p: ViperTone, rate: number) {
  const { viperBassMode: bass, viperClarityMode: clarity } = p
  const sub = bass === 'subwoofer'
  const bassGain = bass === 'harmonic' ? 0.5 : bass === 'pure' ? 0.72 : 1
  const voice = clarity === 'vocal'
  const detail = clarity === 'xhifi'
  const air = clarity === 'ozone'
  const calibrated = p.viperReference
  // 2.3.4 concentrates the low shelf below the nominal turnover and uses
  // a much higher, shallower upper shelf. Keep the custom styles independent.
  const bassHz = calibrated && bass === 'natural' ? p.viperBassHz * 0.8 : p.viperBassHz
  const high = calibrated && (air || clarity === 'natural')
  const treble = air ? 8200 : 6900 - p.viperClarity * 90
  const lift = air ? p.viperClarity : p.viperClarity * 1.12 + Math.min(2.4, p.viperClarity * 0.4)
  return {
    bass: tone(
      rate,
      sub ? Math.max(22, p.viperBassHz * 0.72) : bassHz,
      p.viperBass * bassGain,
      sub || bass === 'punch' ? 'bell' : 'low'
    ),
    clarity: tone(
      rate,
      high ? treble : voice ? 2700 : detail ? 4200 : air ? 6800 : clarity === 'air' ? 8200 : 3700,
      high ? lift : p.viperClarity * (detail ? 0.5 : air ? 0.75 : 1),
      voice || detail ? 'bell' : 'high',
      undefined,
      high && !air ? 1.37 : 1
    )
  }
}

// Low-pass for the measured high-frequency roll-off. Cap the corner
// relative to Nyquist when the OS chooses a lower context sample rate.
function rolloff(rate: number, hz: number, mix = 1) {
  const t = Math.tan(Math.PI * Math.min(0.44, hz / rate))
  const a = 1 / (1 + Math.SQRT2 * t + t * t)
  const b = t * t * a
  const d = 2 * (t * t - 1) * a,
    e = (1 - Math.SQRT2 * t + t * t) * a
  return [1 + mix * (b - 1), d + mix * (2 * b - d), e + mix * (b - e), d, e]
}

// Contours fitted at the 40% bass setting. Each row holds the shelf
// corner and boost, lower-mid correction and a second presence band.
// Cap extrapolation above the measured range to protect playback headroom.
const monitorShapes: Record<string, number[]> = {
  model1: [42, 9, 100, 0.6, 1000, 0],
  model2: [48, 10, 110, 1.5, 1000, 0],
  model3: [67, 12, 160, 1.5, 1000, 0],
  model4: [75, 13, 120, -3, 1000, 0.2],
  model5: [65, 10, 104, -9, 220, -1],
  model6: [75, 14, 210, -5, 950, 1.8],
  model7: [75, 14, 200, -4, 880, 2],
  model8: [59, 14, 95, -5, 350, -0.6],
  model9: [53, 14, 90, -2, 240, 0],
  model10: [68, 14, 94, -11, 970, -2.5],
  model11: [72, 14, 210, 7, 1020, -6.5],
  model12: [74, 14, 110, -6, 960, -3.6],
  model13: [75, 14, 122, -5, 650, -1.5],
  model14: [93, 13, 205, -4, 970, 1.8],
  model15: [75, 14, 210, -5, 950, 1.8],
  model16: [89, 13, 210, -3, 880, 2],
  model17: [112, 14, 250, -1.7, 880, 2],
  model18: [124, 13, 250, -1, 900, 2],
  model19: [124, 13, 240, 0.5, 650, 2]
}

// Only stable, low-order filters are fitted to the measured response.
// Never feed sampled driver output or a driver-specific IR into the player.
function referenceResponse(p: ViperSettings & { mono: boolean }, rate: number, c: number[]) {
  let trim = 0
  const filter = (hz: number, db: number, kind: 'low' | 'high' | 'bell', q?: number) => {
    if (db && hz < rate * 0.48) c.push(...tone(rate, hz, db, kind, q))
  }
  const shape = monitorShapes[p.viperMonitor]
  if (shape && p.viperDynamic) {
    const [cutoff, boost, notch, mid, presence, high] = shape
    const mix = Math.min(1.13, p.viperDynamic / 40)
    filter(cutoff, boost * mix, 'low')
    filter(notch, mid * mix, 'bell', 1.45)
    filter(presence, high * mix, 'bell', 1.35)
  }
  const bass = p.viperBass
  if (bass && p.viperBassMode === 'natural') {
    trim -= 0.7 * Math.min(bass / 4, 1)
    filter(p.viperBassHz * 1.7, -0.28 * bass, 'bell', 0.88)
  } else if (bass && p.viperBassMode === 'pure') {
    const mix = Math.min(1, bass / 6)
    trim -= 3.65 * mix
    filter(590, -3 * mix, 'low')
    filter(p.viperBassHz * 1.95, -13 * mix, 'bell', 1.12)
    filter(90, Math.max(0, bass - 6) * 0.94, 'low')
    filter(18000, -2.5 * mix, 'high')
  } else if (bass && p.viperBassMode === 'subwoofer') {
    trim -= 6 * Math.min(1, bass / 6)
    filter(p.viperBassHz, -0.95 * bass, 'bell', 1.1)
  }
  if (p.viperClarityMode === 'xhifi' && p.viperClarity) {
    const v = p.viperClarity
    filter(180, 0.5 * v, 'high')
    filter(900, -0.36 * v, 'bell', 1.8)
    filter(3800, 0.46 * v, 'high')
  }
  if (p.viperExciter) {
    const v = p.viperExciter / 100
    filter(4300, -1.45 * v, 'bell', 0.8)
    filter(7950, 3.55 * v, 'high')
  }
  if (p.viperField && !p.mono) {
    const f = p.viperField / 100
    filter(220, -0.6 * f, 'low')
    filter(7200, 3.4 * f - 0.9 * Math.min(1, f * 5), 'high')
    filter(2300, 1.4 * f, 'bell', 0.6)
  }
  if (p.viperEq) {
    // Compensate spectral tilt without changing a uniform EQ curve.
    const slope = p.viperBands[9] - p.viperBands[4]
    filter(5400, -0.49 * slope, 'low')
    filter(10500, 0.3 * (p.viperBands[8] - p.viperBands[6]), 'bell', 1.1)
  }
  if (p.viperSpeaker) {
    trim -= 5
    filter(470, 8, 'bell', 1.6)
    filter(2400, -1, 'bell', 0.85)
    c.push(...rolloff(rate, 13500))
  }
  if (p.viperCrossfeed && !p.viperSpeaker && !p.mono) {
    const x = Math.min(1, p.viperCrossfeed / 30)
    filter(730, -(0.95 * x + p.viperCrossfeed * 0.011), 'high')
    c.push(...rolloff(rate, 14600, x))
  }
  return trim
}

// Models fitted from independent broadband measurements. Decode on the
// control thread and reuse the current pair through unrelated edits.
let cachedPhones: { key: string; lead: number; ears: Float32Array[] } | undefined

function headphonePlan(name: string, rate: number, aligned: boolean) {
  const model = headphoneModel[name as keyof typeof headphoneModel]
  if (!model) return null
  // Near has a short, energetic precursor. Shifting its phase to make it
  // causal audibly changes the direct path. Spend 2.67 ms in both modes.
  const lead = aligned || !model.causal.length ? model.lead : 0
  const key = [name, rate, lead].join('/')
  if (cachedPhones?.key === key) return cachedPhones
  const encoded = !lead && model.causal.length ? model.causal : model.aligned
  const ratio = rate / 48000
  const offset = Math.round(lead * ratio)
  const ears = encoded.map((code: string) => {
    const data = atob(code)
    const h = new Float32Array((data.length / 18) * 16)
    for (let i = 0, p = 0; i < h.length; i += 16) {
      const scale = ((data.charCodeAt(p) + 256 * data.charCodeAt(p + 1)) / 65535) ** 2 / 127
      p += 2
      for (let k = 0; k < 16; k++) {
        const a = data.charCodeAt(p++)
        h[i + k] = (a > 127 ? a - 256 : a) * scale
      }
    }
    if (ratio === 1) return h
    // Anchor the direct impulse exactly. Resample its reflections with
    // a band-limited kernel, leaving ultrasonic content on the dry path.
    const direct = h[lead]
    h[lead] = 0
    const cutoff = Math.min(1, ratio)
    const out = Float32Array.from({ length: Math.ceil(h.length * ratio) }, (_, i) => {
      const pos = lead + (i - offset) / ratio
      let y = 0
      const radius = 12 / cutoff
      const end = Math.min(h.length - 1, Math.floor(pos + radius))
      for (let j = Math.max(0, Math.ceil(pos - radius)); j <= end; j++) {
        const w = Math.PI * (pos - j) * cutoff
        y += h[j] * (w === 0 ? 1 : Math.sin(w) / w) * (0.5 + 0.5 * Math.cos(w / 12))
      }
      return (y * cutoff) / ratio
    })
    out[offset] += direct
    return out
  })
  return (cachedPhones = { key, lead: offset, ears })
}

// The optional graphic EQ gets its own state. Crossfade whole banks on
// edits, so moving a pole never interpolates an unstable denominator.
function voicing(p: ViperSettings & { mono: boolean }, rate: number) {
  const c: number[] = []
  // Match the public EqualizerSurface preview: first level as broadband
  // gain, then relative high shelves. A uniform curve stays perfectly flat.
  const trim = p.viperReference ? referenceResponse(p, rate, c) : 0
  const gain = 10 ** (((p.viperEq ? p.viperBands[0] : 0) + trim) / 20)
  if (p.viperEq) {
    for (let i = 1; i < p.viperBands.length; i++) {
      const delta = p.viperBands[i] - p.viperBands[i - 1]
      const hz = 31.25 * 2 ** i
      if (delta && hz < rate / 2) c.push(...tone(rate, hz, delta, 'high'))
    }
  }
  if (p.viperSpeaker) {
    const t = Math.tan((Math.PI * p.viperSpeakerLow * (p.viperReference ? 0.56 : 1)) / rate)
    const a = 1 / (1 + Math.SQRT2 * t + t * t)
    c.push(a, -2 * a, a, 2 * (t * t - 1) * a, (1 - Math.SQRT2 * t + t * t) * a)
    c.push(...tone(rate, p.viperSpeakerHigh, p.viperReference ? 1 : -2.5, 'high'))
  }
  return c.length || gain !== 1 ? { key: gain + ':' + c.join(','), gain, coefficients: c } : null
}

function roomPlan(p: ViperSettings, rate: number, mono: boolean) {
  if (!p.viperVerb) return null
  if (p.viperReference)
    return {
      reference: true,
      feedback: 0.7 + 0.028 * p.viperArea,
      damping: 0.004 * p.viperDamping,
      width: mono ? 0 : p.viperRoomWidth / 10,
      wet: 0.03 * p.viperReverbWet,
      dry: p.viperDry / 50
    }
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

// Optional matching of the measured 48 kHz direct peak. The shared
// 128-frame guard already supplies part of the driver's base latency.
// Pure bass, EQ and headphone processing add independent delays.
function referenceDelay(p: ViperSettings, rate: number, phones: boolean) {
  const vhs = p.viperRoom === 'near' ? 3712 : p.viperRoom === 'studio' ? 4607 : 3584
  const frames =
    255 +
    (p.viperEq ? 256 : 0) +
    (phones ? vhs : 0) +
    (p.viperBassMode === 'pure' && p.viperBass ? 1055 : 0) +
    (p.viperImpulse && p.viperWet === 100 ? 3584 : 0)
  return Math.max(0, Math.round((frames * rate) / 48000) - 128)
}

export function viperPlan(
  p: ViperSettings & { mono: boolean; reverb?: number; echo?: number },
  rate: number
) {
  if (!p.viperEnabled) return null
  const reference = !!p.viperReference
  const spatial = (x: number) => (p.mono ? 0 : x)
  const rooms: Record<string, number> = { near: 0.2, studio: 0.38, stage: 0.55, hall: 0.7, cinema: 1 }
  const room = spatial(p.viperSpeaker ? 0 : rooms[p.viperRoom] || 0)
  const cross = spatial(
    p.viperSpeaker
      ? 0
      : reference
        ? Math.min(0.36, p.viperCrossfeed * 0.005 + 0.08 * Math.min(1, p.viperCrossfeed / 30))
        : p.viperCrossfeed * 0.003
  )
  const phones = room && reference ? headphonePlan(p.viperRoom, rate, !!p.viperLatency) : null
  const padding = reference && p.viperLatency ? referenceDelay(p, rate, !!room) : (phones?.lead ?? 0)
  const balance = spatial(p.viperBalance / 100)
  const bank = voicing(p, rate)
  const verb = roomPlan(p, rate, p.mono)
  // Both wet buses are in series. Reserve headroom before the shared
  // peak guard instead of letting feedback repeatedly drive the ceiling.
  const layers = (p.reverb ?? 0) / 75 + (p.echo ?? 0)
  const stacked = !!verb && verb.wet > 0 && layers > 0
  // RMS build-up of a recirculating signal is proportional to
  // 1 / sqrt(1 - feedback²). Normalize at the smallest reference room,
  // then bound the correction so a very wet stack cannot mute the track.
  const buildup = stacked && reference ? Math.sqrt(0.51 / (1 - verb.feedback ** 2)) : 1
  const reserve = stacked ? Math.min(16, 20 * Math.log10(1 + layers * verb.wet * 0.72 * buildup)) : 0
  const width = spatial(p.viperSurround * 0.004)
  // The nine panel positions pair widths 120…200 with depths 200…800.
  // Keep continuous control below the first pair, down to true bypass.
  const field = spatial(p.viperField / 100)
  const depth = field < 0.2 ? field * 1.25 : (50 + field * 750) / 800
  const center = spatial(p.viperCenter)
  const monoBass = spatial(p.viperMonoBass / 100)
  if (!(
    padding ||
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
    padding,
    bank,
    phones,
    verb,
    reference: Number(reference),
    rightDelay: reference ? spatial(Math.min(1, p.viperSurround / 50)) : 0,
    balance,
    knee,
    hysteresis: p.viperKneeGain ? 1 - time(p.viperKneeGain / 2) : 0,
    makeup: linear(p.viperFet ? makeup : 0),
    crest: linear(p.viperCrest),
    adapt: p.viperAdapt / p.viperRelease,
    autoAttack: Number(p.viperAutoAttack),
    autoRelease: Number(p.viperAutoRelease),
    bassPole: pole(p.viperBassHz),
    subwoofer: Number(p.viperBassMode === 'subwoofer' && p.viperBass > 0),
    harmonics: p.viperBassMode === 'harmonic' ? p.viperBass / 12 : 0,
    pure: p.viperBassMode === 'pure' ? p.viperBass / (reference ? 960 : 12) : 0,
    detail: p.viperClarityMode === 'xhifi' ? p.viperClarity / 8 : 0,
    exciter: p.viperExciter / (reference ? 1750 : 100),
    ozone: !reference && p.viperClarityMode === 'ozone' ? p.viperClarity / 16 : 0,
    // The panel's nominal on position measures as dry in 2.3.4. Keep
    // adjustable saturation above it with a continuous knee.
    tube:
      (p.viperTube / 100) * (reference ? 0.0005 + 0.9995 * Math.max(0, p.viperTube / 50 - 1) ** 1.25 : 1),
    analog: p.viperAnalog / 100,
    cross,
    width: reference ? Math.max(0, width - 0.2) * 0.5 : width,
    field,
    depth,
    room: reference ? 0 : room,
    monoBass,
    center: (linear(center) - 1) * (reference && field ? 0.13 : 1),
    delay: (p.viperDelay * rate) / 1000,
    // Interpret the six profile values as two spectral splits, two
    // detector times and two dynamic weights. The legacy three choices
    // retain their response for existing saved profiles.
    dynamicPole: pole(
      reference && model
        ? 35
        : (model?.[0] ?? (monitor === 'speaker' ? 150 : monitor === 'phones' ? 75 : 110))
    ),
    dynamicHigh: pole(model?.[1] ?? 6000),
    dynamicAttack: time(model ? model[2] * (reference ? 0.6 : 0.2) : 5),
    dynamicRelease: time(model ? model[3] * 2 : 140),
    dynamic:
      p.viperDynamic *
      (model
        ? reference
          ? 0.006 + 0.00003 * model[4]
          : 0.006 + model[4] * 0.0002
        : monitor === 'speaker'
          ? 0.008
          : monitor === 'phones'
            ? 0.012
            : 0.01),
    dynamicAir: model && !reference ? (p.viperDynamic * model[5]) / 16000 : 0,
    agc,
    rise: time(reference ? 130 - 50 * agc : 1250 - 1050 * agc),
    fall: time(reference ? 7.2 : 65 - 55 * agc),
    maxGain: p.viperMaxGain,
    target: linear(p.viperTarget) * (reference ? 1.48 + 0.33 * agc : 1),
    compression: p.viperFet ? 1 - 1 / p.viperRatio : 0,
    threshold: p.viperThreshold,
    attack: time(p.viperAttack),
    release: time(p.viperRelease),
    // Even a single resonant tank can exhaust the full-scale margin.
    // Keep its nominal gain and catch only the peaks in the final guard.
    ceiling: linear(Math.min(p.viperCeiling, stacked ? -1.5 : verb?.wet ? -0.5 : 0)),
    trim: linear(p.viperTrim - reserve)
  }
}
