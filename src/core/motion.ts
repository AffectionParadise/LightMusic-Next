// Timing from LightMusic 3.1 AlbumCoverLabel, LyricRowMotion and LyricWordMotion.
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
// Integrate once at 120 Hz. The compositor interpolates this normalized offset
// independently for each row in the cascade.
export const rowSpring = (() => {
  let y = 1,
    velocity = 0
  const values = [y]
  for (let i = 0; i < 108; i++) {
    velocity += (-135 * y - 17.5 * velocity) / 120
    y += velocity / 120
    values.push(y)
  }
  values[values.length - 1] = 0
  return values
})()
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
  const lead = timed ? 68 + 38 * sustain : 48
  const lift = (0.075 + 0.059 * sustain) * (timed ? 1 : 0.65)
  const attack = Math.min(240, 106 + 0.22 * duration)
  const release = Math.max(attack, duration - 50 - 65 * sustain)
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
  return { offset: -lift * 1.22 * height, glow: intensity * attackLight * releaseLight }
}
