// Normalized against the incoming row and following rows at 47.55–48.30 s.
// Zero velocity at both ends, with most of the travel in the first 300 ms.
export const flowDuration = 520
export const flowDelay = (rank: number) => 60 * Math.min(5, Math.max(0, rank))
export const flowCurve = Array.from({ length: 66 }, (_, index) => {
  const t = index / 65
  return (1 - t) ** 4.8 * (1 + 4.8 * t)
})

function smooth(t: number) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
}

// The sweep follows the actual syllable timestamps. Motion is a slower wave
// across the whole note, so an unevenly timed vowel can keep opening in place.
export function noteMotion(elapsed: number, duration: number, index = 0, count = 1, timed = true) {
  if (duration <= 0 || elapsed <= 0) return { offset: 0, scale: 1, glow: 0 }
  const long = timed ? smooth((duration - 0.48) / 1.12) : 0
  const position = count < 2 ? 0 : index / (count - 1)
  const phase = elapsed / duration
  const delay = position * 0.34
  const lift = smooth((elapsed - delay * duration) / Math.min(0.24 + duration * 0.34, duration * 0.64))
  const attack = smooth((phase - delay) / 0.51)
  const fall = smooth((phase - delay - 0.52) / 0.58)
  const tail = 1 - smooth((elapsed - duration) / 0.32)
  const swell = attack * (1 - fall) * tail * long
  const light = smooth(elapsed / Math.min(0.15, duration * 0.42)) * tail
  return {
    offset: -(timed ? 0.09 : 0.048) * lift - 0.047 * swell,
    scale: 1 + 0.128 * swell,
    glow: light * (timed ? 0.13 : 0.06) + 0.87 * swell
  }
}

// Offset each glyph by the extra width to its left and centre the whole run.
// Independent scales around a shared pivot would close gaps at the wavefront.
export function noteRun(elapsed: number, duration: number, letters: { share: number }[]) {
  let extra = 0
  const strength = Math.min(1, 5 / letters.length)
  const run = letters.map(({ share }, index) => {
    const motion = noteMotion(elapsed, duration, index, letters.length)
    const stretch = (motion.scale - 1) * strength
    const x = extra + (share * stretch) / 2
    extra += share * stretch
    return { ...motion, scale: 1 + stretch, x }
  })
  for (const [i, glyph] of run.entries()) glyph.x = (glyph.x - extra / 2) / letters[i].share
  return run
}
