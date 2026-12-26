// Cover timing follows LightMusic 3.1 AlbumCoverLabel. Lyric calibration: docs/guides/lyrics-native.md.
function spring(t: number, frequency: number) {
  const phase = t * frequency
  return t >= 1 ? 1 : 1 - Math.exp(-4.7 * t) * (Math.cos(phase) + (4.7 / frequency) * Math.sin(phase))
}
export function coverSpring(from: number, to: number) {
  return Array.from({ length: 35 }, (_, i) => {
    const scale = (frequency: number) => from + (to - from) * spring(i / 34, frequency)
    return { scale: scale(12) + ' ' + scale(18) }
  })
}
// Normalized displacement, measured against native portrait playback. On
// a duet handoff all lines move together instead of starting a second wave.
export const rowDuration = 820
export const rowDelay = (rank: number) => Math.min(192, Math.max(0, rank) * 48)
function lyricSpring(frequency: number, damping: number, attackLag = 0) {
  const damped = Math.sqrt(1 - damping * damping)
  return Array.from({ length: 109 }, (_, i) => {
    const ms = (i / 108) * rowDuration
    // Ease into the initial acceleration. Recover the small phase lag
    // before settling, without adding a frame of delay to every row.
    const lag = attackLag * ease(ms / 100) * (1 - ease((ms - 110) / 240))
    const phase = (frequency * (ms - lag)) / 1000
    return i === 108
      ? 0
      : Math.exp(-damping * phase) *
          (Math.cos(phase * damped) + (damping / damped) * Math.sin(phase * damped))
  })
}
export const rowSpring = lyricSpring(11.5, 0.88, 6)
export const handoffSpring = lyricSpring(10.3, 0.92)

// In a two-column player the outgoing and incoming rows travel together.
// The rows below catch up during the same move, without a second bounce.
export const wideRowDuration = 365
export const wideLift = 0.058
export const wideRowCurve = Array.from({ length: 49 }, (_, i) => (1 + Math.cos(Math.PI * i / 48)) / 2)
export const wideRowDelay = (rank: number) => Math.max(0, Math.min(3, rank - 1)) * 15

// Desktop duet rows accelerate together and settle without a second wave.
export const duetRowDuration = 610
// Leave a longer phrase in focus when the reply is short. Give a long
// reply the reading position sooner. Count source cues, never wrapped
// fragments, and leave time for the move before the next line arrives.
export function duetHold(outgoing: number, incoming: number, availableMs: number, hold = 300, duration = duetRowDuration) {
  if (!outgoing || !incoming || availableMs < 1000) return 0
  const ratio = Math.max(0.6, Math.min(1.4, outgoing / incoming))
  return Math.max(0, Math.min(Math.round(hold * ratio), availableMs - duration))
}
// The same 20 px character cell moves about two thirds of a pixel in
// the desktop duet. Its rise spans the syllable rather than ending early.
export function duetLift(progress: number) {
  return -0.033 * progress * progress * (3 - 2 * progress)
}
export const duetRowCurve = Array.from({ length: 61 }, (_, i) => {
  const ms = duetRowDuration * i / 60
  const travel = ms - 30 * (1 - Math.exp(-ms / 30))
  return i === 60 ? 0 : (1 - travel / (duetRowDuration - 30)) ** 3
})

// When the decoder gets ahead of the output clock, hold the last accepted
// sample until the next snapshot. A seek resets the previous sample.
export function lyricFrame(snapshot: number, sample: number, previous: number, rate: number) {
  const limit = snapshot + 0.055 * rate
  const held = previous > snapshot && previous <= limit ? previous : snapshot
  return sample > held && sample <= limit ? sample : held
}

function ease(t: number) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (10 + t * (6 * t - 15))
}
export function wordMotion(
  elapsed: number,
  duration: number,
  timed: boolean,
  surface: 'list' | 'desktop' = 'list'
) {
  if (duration <= 0 || elapsed <= -110 || elapsed >= duration + 350) return { offset: 0, glow: 0 }
  const sustain = ease((duration - 120) / 920)
  const list = surface === 'list'
  const lead = list ? (timed ? 90 : 68) : timed ? 68 + 38 * sustain : 48
  const lift = (0.075 + 0.059 * sustain) * (timed ? 1 : 0.65)
  // Let long notes grow gradually, with a shallower arc on fast syllables.
  const attack = list ? Math.min(380, 110 + 0.26 * duration) : Math.min(240, 106 + 0.22 * duration)
  const release = Math.max(attack, duration - (list ? 92 + 95 * sustain : 50 + 65 * sustain))
  const end = Math.max(attack + 210, duration + 270 + 76 * sustain)
  let rise = ease((elapsed + lead) / (attack + lead))
  if (release > attack) {
    const drift = 0.22 * sustain * ease((release - attack) / 300)
    rise *= 1 - drift + drift * ease((elapsed - attack) / (release - attack))
  }
  const height = rise * (1 - ease((elapsed - release) / (end - release)))
  if (surface === 'desktop') {
    const glow =
      duration < 1000 ? 0 : ease(elapsed / Math.min(320, duration * 0.3)) * ease((duration - elapsed) / 240)
    return { offset: -lift * height, glow }
  }
  // A short syllable still catches the light. Sustained notes open more slowly
  // and keep their halo briefly as the next word starts.
  const attackLight = ease(elapsed / Math.min(320, 65 + duration * 0.22))
  const releaseLight = ease((duration + 230 - elapsed) / 300)
  const intensity = timed ? 0.45 + 0.55 * sustain : 0.36 + 0.25 * sustain
  const amplitude = (timed ? 1 : 0.7) * (0.05 + 0.083 * sustain)
  return { offset: -amplitude * height, glow: intensity * attackLight * releaseLight }
}

// The base lift persists until the line retires, independently of the
// temporary halo. Never extend a timestamp to keep the text raised.
export function sungLift(elapsedSeconds: number, durationSeconds: number, timed: boolean) {
  if (!timed || elapsedSeconds <= 0 || durationSeconds <= 0) return 0
  return -0.068 * ease(elapsedSeconds / Math.min(0.69, Math.max(0.23, durationSeconds * 0.8)))
}

// Keep the time fraction exact. Compensate only the optical edge of
// expanded lettering, returning to the same endpoints at both ends.
export function sustainedSweep(p: number) {
  return p - 0.28 * p * p * p * (1 - p)
}

// The landscape recording shows a small rise that stays in place once
// the highlight passes. Move the halo independently of that baseline.
export function wideGlyph(progress: number, from: number, share: number, tailMs: number) {
  const center = from + share / 2
  const start = Math.min(0.65, Math.max(0, center - 0.08))
  // A sustained single character owns the entire interval. Start raising
  // it immediately and hold the final height as its halo recedes.
  const lift = share === 1 ? ease(progress / 0.7) : ease((progress - start) / 0.35)
  const pulse = ease(1 - Math.abs(progress - center - 0.12) / 0.36) *
    ease(progress / 0.12) * (1 - ease(tailMs / 240))
  return { offset: -wideLift * lift, scale: 1 + 0.014 * pulse, glow: 0.42 * pulse }
}

// A long word swells progressively across its glyphs. The luminance
// frontier is separate, so the last letters never restart the sweep.
export function sustainedGlyph(phase: number, index: number, count: number, tailMs = 0, durationMs = 0) {
  // On long holds, let the wave travel further in time instead of raising
  // the trailing letters together. Preserve short holds and peak height.
  const hold = ease((durationMs - 1750) / 1250)
  const peak = 0.6 + ((0.28 + 0.07 * hold) * index) / Math.max(1, count - 1)
  const distance = (phase - peak) / (phase < peak ? 0.44 - 0.02 * hold : 0.53)
  const weight = Math.max(0, 1 - Math.abs(distance))
  const swell = weight * weight * (3 - 2 * weight) * (1 - ease(tailMs / 310))
  const rise = 0.48 - 0.02 * hold
  const base = 0.066 * ease((phase - (peak - rise)) / rise)
  const halo = 0.8 * swell + 0.12 * ease(phase / 0.48) * (1 - ease(tailMs / 300))
  return { offset: -base - 0.074 * swell, scale: 1 + 0.094 * swell, glow: halo }
}

// Transfer a little of the lift to the neighbouring syllables. Keep the
// current glyph sharp, feather the leading edge, and let the trailing edge settle.
type WordMotion = ReturnType<typeof wordMotion>
export function wordFocus(self: WordMotion, previous?: WordMotion, next?: WordMotion) {
  const lead = previous?.glow ?? 0,
    trail = next?.glow ?? 0
  const focus = 1 - ease(self.glow / 0.42)
  const blur = Math.max(lead * 0.031, trail * 0.018) * focus
  const shoulder = Math.min((previous?.offset ?? 0) * 0.24, (next?.offset ?? 0) * 0.16)
  return { offset: Math.min(self.offset, shoulder), blur }
}
