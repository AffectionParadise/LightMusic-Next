import { dynamicModels, roomAreas, roomWidths, type ViperSettings } from '../../../shared/viper'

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

// Independent, low-order fits to the left and right magnitude envelopes.
// Triples are Hz, dB and Q. Pairs are synthetic path lengths (48 kHz
// samples) and signed return levels. No driver kernels are embedded.
type Ear = { gain: number; bands: number[]; taps: number[] }
const headphoneFits: Record<string, Ear[]> = {
  near: [
    {
      gain: 0.3,
      bands: [
        7551, -9, 4.8, 63, -5.6, 6.5, 2670, 2.6, 0.95, 33, 3.5, 6.5, 14254, 2.7, 2.1, 265, 1.7, 2.1, 1335,
        -2.7, 3.2, 8980, -3.3, 6.5, 111, -1.8, 6.5
      ],
      taps: [813, -0.04, 1354, -0.08, 1975, 0.04, 2700, -0.04]
    },
    {
      gain: 0.1,
      bands: [
        7551, -8.6, 3.2, 63, -6.7, 6.5, 31, 4.2, 6.5, 3364, 2.2, 0.65, 14254, 3.4, 2.1, 44, 3.9, 6.5, 250,
        1.8, 1.4, 111, -2.6, 6.5, 1414, -2.1, 3.2
      ],
      taps: [541, 0.14, 1020, -0.05, 1930, -0.04, 2500, 0.04]
    }
  ],
  studio: [
    { gain: -0.55, bands: [], taps: [705, 0.39] },
    { gain: -0.55, bands: [], taps: [705, -0.39] }
  ],
  stage: [
    {
      gain: -2.6,
      bands: [
        1587, -7.2, 1.4, 79, 3.6, 0.42, 6727, -6.8, 2.1, 4000, 5.5, 2.1, 20159, -7.2, 2.1, 26, 4.9, 3.2,
        10679, -5.9, 6.5, 167, 4.6, 6.5, 70, -2.9, 3.2
      ],
      taps: [308, -0.17, 718, 0.105, 1242, 0.115, 1846, -0.075, 2590, 0.05]
    },
    {
      gain: -2.1,
      bands: [
        79, 5, 0.95, 6727, -8.2, 6.5, 1682, -5.8, 1.4, 3775, 4.2, 1.4, 10679, -7.5, 3.2, 20159, -5.5, 1.4,
        12699, 5.7, 3.2, 236, 3.7, 6.5, 5993, -6.3, 6.5
      ],
      taps: [263, 0.16, 610, -0.13, 1158, -0.11, 1803, 0.084, 2449, -0.055]
    }
  ],
  hall: [
    {
      gain: -2.3,
      bands: [
        1498, -8.6, 2.1, 140, 3, 0.42, 7127, -5.2, 2.1, 4238, 6, 3.2, 10679, -9, 4.8, 26, 5.5, 2.1, 20159,
        -6.5, 2.1, 12699, 5.4, 3.2, 6350, -2.8, 3.2
      ],
      taps: [308, -0.105, 817, 0.09, 1118, 0.085, 1703, -0.068, 2749, 0.055]
    },
    {
      gain: -2.1,
      bands: [
        1587, -7.8, 2.1, 88, 3.6, 0.42, 6727, -9.2, 4.8, 4000, 4.9, 2.1, 10679, -6, 4.8, 20159, -5.9, 1.4,
        12699, 6.5, 3.2, 5993, -3.6, 6.5, 11314, -5.7, 6.5
      ],
      taps: [263, 0.09, 610, -0.084, 1141, 0.085, 1747, -0.08, 2563, 0.056]
    }
  ],
  cinema: [
    {
      gain: -3,
      bands: [
        118, 3.9, 0.42, 6727, -7.3, 2.1, 20159, -8.2, 0.95, 1587, -3.4, 0.95, 420, 4.5, 6.5, 315, -5.5, 6.5,
        3564, 2.5, 1.4, 11314, -8.2, 6.5, 12699, 6.5, 4.8
      ],
      taps: [358, -0.18, 796, -0.135, 1235, 0.12, 1824, 0.11, 2527, -0.067]
    },
    {
      gain: -2.1,
      bands: [
        70, 7, 2.1, 8000, -6.2, 0.95, 1414, -10.4, 6.5, 223, 7, 6.5, 20159, -6.8, 1.4, 2119, -4.4, 6.5, 250,
        -4.7, 6.5, 4490, 4.4, 6.5, 1587, 4.2, 6.5
      ],
      taps: [313, 0.2, 665, -0.16, 1191, 0.118, 1830, 0.105, 2478, -0.06]
    }
  ]
}
function headphonePlan(name: string, rate: number) {
  const ears = headphoneFits[name]?.map(({ gain, bands, taps }, right) => {
    const coefficients: number[] = []
    for (let i = 0; i < bands.length; i += 3) {
      if (bands[i] < rate * 0.44)
        coefficients.push(...tone(rate, bands[i], bands[i + 1], 'bell', bands[i + 2]))
    }
    // Model the narrow lower-mid reflections with separate phase shifts.
    // All-pass poles keep the direct peak in place and spread the decay.
    const phase = (hz: number, q: number) => {
      const angle = (2 * Math.PI * hz) / rate
      const alpha = Math.sin(angle) / (2 * q)
      const a1 = (-2 * Math.cos(angle)) / (1 + alpha)
      const a2 = (1 - alpha) / (1 + alpha)
      coefficients.push(a2, a1, 1, a1, a2)
    }
    if (name === 'stage' || name === 'hall') {
      const stage = name === 'stage'
      const depth = right ? (stage ? 0.8 : -3.2) : stage ? -5 : -6.1
      coefficients.push(...tone(rate, 1000, depth, 'bell', 24))
      phase(right ? (stage ? 1010 : 1021) : 990, 38)
    } else if (name === 'cinema') {
      if (!right) coefficients.push(...tone(rate, 750, -8, 'bell', 19))
      else coefficients.push(...tone(rate, 1000, 3.2, 'bell', 18))
      phase(right ? 1004 : 989, 36)
    }
    const pole = name === 'studio' ? 0.6 : 0.72
    return {
      gain: 10 ** (gain / 20),
      coefficients,
      pole: 1 - (1 - pole) ** (48000 / rate),
      taps: taps.map((v, i) => (i % 2 ? v : Math.max(1, Math.round((v * rate) / 48000))))
    }
  })
  return ears && { ears, key: name + ':' + rate }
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
  const padding = reference && p.viperLatency ? referenceDelay(p, rate, !!room) : 0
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
    phones: room && reference ? headphonePlan(p.viperRoom, rate) : null,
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
