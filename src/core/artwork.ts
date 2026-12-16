// Adapted from LightMusic 3.1 PaletteHelper, FluidHelper and FbmHelper.
// All time values are in seconds. No animation state lives in the pixel loops.
export type RGB = [number, number, number]
type Sample = [number, number, number, number]
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (v: number) => v * v * (3 - 2 * v)
const distance = (a: Sample, b: Sample) =>
  2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2

export function palette(pixels: Uint8ClampedArray) {
  const samples: Sample[] = []
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2],
      a = pixels[i + 3]
    if (a < 24) continue
    samples.push([r, g, b, (a / 255) * (0.35 + (1.65 * (Math.max(r, g, b) - Math.min(r, g, b))) / 255)])
  }
  if (!samples.length) samples.push([42, 45, 55, 1])
  const centers: Sample[] = [[...samples.reduce((a, b) => (a[3] >= b[3] ? a : b))]]
  while (centers.length < 6) {
    let best = 179,
      pick: Sample | undefined
    for (const sample of samples) {
      let nearest = Infinity
      for (const c of centers) nearest = Math.min(nearest, distance(c, sample))
      if (nearest * sample[3] > best) {
        best = nearest * sample[3]
        pick = sample
      }
    }
    if (!pick) break
    centers.push([...pick])
  }
  for (let pass = 0; pass < 10; pass++) {
    const sums = centers.map((): Sample => [0, 0, 0, 0])
    for (const sample of samples) {
      let nearest = Infinity,
        group = 0
      for (let i = 0; i < centers.length; i++) {
        const d = distance(centers[i], sample)
        if (d < nearest) {
          nearest = d
          group = i
        }
      }
      const sum = sums[group]
      for (let c = 0; c < 3; c++) sum[c] += sample[c] * sample[3]
      sum[3] += sample[3]
    }
    centers.forEach((c, i) => {
      c[3] = sums[i][3]
      if (c[3]) for (let j = 0; j < 3; j++) c[j] = sums[i][j] / c[3]
    })
  }
  const ranked = centers.filter((c) => c[3]).sort((a, b) => b[3] - a[3])
  const colors = ranked.map(([r, g, b]): RGB => [Math.round(r), Math.round(g), Math.round(b)])
  // PaletteHelper.extractPairVisualAppeal ignores tiny accents and borders.
  const total = ranked.reduce((sum, c) => sum + c[3], 0)
  const candidates = ranked
    .map((sample, i) => {
      const [r, g, b] = colors[i],
        max = Math.max(r, g, b),
        delta = max - Math.min(r, g, b)
      const angle =
        delta === 0
          ? 0
          : max === r
            ? (g - b) / delta
            : max === g
              ? 2 + (b - r) / delta
              : 4 + (r - g) / delta
      return {
        sample,
        rgb: colors[i],
        area: sample[3] / total,
        hue: ((angle + 6) % 6) / 6,
        sat: delta / (max || 1),
        light: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
      }
    })
    .filter((c) => c.area >= 0.02)
  const chromatic = candidates.some((c) => c.sat >= 0.15)
  function quality(c: (typeof candidates)[number]) {
    return (
      (0.2 +
        0.4 * clamp(1 - Math.abs(c.sat - 0.6) / 0.75) +
        0.4 * clamp(1 - Math.abs(c.light - 0.5) / 0.5)) *
      (chromatic && c.sat < 0.08 ? 0.55 : 1)
    )
  }
  let score = -1,
    pair = [colors[0], colors[0]]
  for (const [i, a] of candidates.entries())
    for (const b of candidates.slice(i + 1)) {
      const coverage = (a.area + b.area) / 2 + Math.sqrt(a.area * b.area)
      const separation = Math.sqrt(distance(a.sample, b.sample)) / (3 * 255)
      const diff = Math.abs(a.hue - b.hue)
      const harmony =
        Math.min(a.sat, b.sat) < 0.12
          ? 1
          : 0.65 + 0.35 * clamp(1 - Math.abs(Math.min(diff, 1 - diff) - 0.14) / 0.36)
      const value =
        coverage * (0.2 + 0.8 * clamp(separation / 0.32)) * harmony * Math.sqrt(quality(a) * quality(b))
      if (value > score) {
        score = value
        pair = a.light <= b.light ? [a.rgb, b.rgb] : [b.rgb, a.rgb]
      }
    }
  return { colors, pair }
}

const srgb = Uint8Array.from({ length: 4097 }, (_, i) => {
  const v = i / 4096
  return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
})
export const linear = (n: number) => (n <= 10.31475 ? n / 3294.6 : ((n / 255 + 0.055) / 1.055) ** 2.4)
const channel = (v: number) => srgb[Math.round(clamp(v) * 4096)]
// Warp a continuous field of album colours around a slowly travelling centre.
// The same field is sampled at every resolution, without random grain.
export function fluid(pixels: Uint8ClampedArray, w: number, h: number, colors: RGB[], t: number) {
  const points = Array.from({ length: 7 }, (_, i) => {
    const angle = (i * Math.PI) / 3 + 0.28 + t * 0.104
    const radius = i === 6 ? 0.09 : 0.48 + 0.08 * Math.sin(t * 0.27 + i)
    const color = colors[i % colors.length]
    const energy = [0.66, 1.09, 0.42, 0.98, 0.54, 1.14, 0.3][i]
    const peak = Math.max(...color, 1)
    // Alternate pools of light and shadow even on monochrome artwork.
    const gain = energy * (0.55 + 118 / Math.max(peak, 60))
    const light = color.map((c) => linear(Math.min(255, (c + 7) * gain)))
    return {
      x: 0.5 + radius * Math.cos(angle) + 0.08 * Math.sin(0.29 * t + 2 * i),
      y: 0.5 + radius * Math.sin(angle) + 0.1 * Math.cos(0.21 * t + i),
      spread: 14 + 4 * Math.cos(t * 0.17 + 1.7 * i),
      light
    }
  })
  const cx = 0.5 + 0.13 * Math.sin(t * 0.21),
    cy = 0.5 + 0.14 * Math.cos(t * 0.16)
  const curl = 2.35 + 0.58 * Math.sin(0.25 * t)
  for (let row = 0, k = 0; row < h; row++) {
    const y = row / Math.max(1, h - 1)
    const dy = y - cy,
      wave = 0.13 * Math.sin(y * 6.7 + t * 0.4)
    for (let col = 0; col < w; col++, k += 4) {
      const x = col / Math.max(1, w - 1),
        dx = x - cx
      const angle = curl / (1 + 10 * (dx * dx + dy * dy))
      const c = Math.cos(angle),
        s = Math.sin(angle)
      const u = cx + c * dx - s * dy + wave
      const v = cy + s * dx + c * dy + 0.13 * Math.sin(x * 6.4 - t * 0.26 + 2 * wave)
      let r = 0,
        g = 0,
        b = 0,
        sum = 0
      for (const p of points) {
        const d = (u - p.x) ** 2 + (v - p.y) ** 2
        const weight = Math.exp(-d * p.spread)
        sum += weight
        r += p.light[0] * weight
        g += p.light[1] * weight
        b += p.light[2] * weight
      }
      const fold = Math.cos(7.5 * u - 5.8 * v + 1.1 * Math.sin(5 * v + t * 0.33) + t * 0.28)
      const f = ((0.76 + 0.36 * fold) * (1 - 0.2 * y)) / sum
      pixels[k] = channel(r * f)
      pixels[k + 1] = channel(g * f)
      pixels[k + 2] = channel(b * f)
      pixels[k + 3] = 255
    }
  }
}

// Use a seeded 32-bit lattice in place of the JVM's long arithmetic.
function noise(x: number, y: number, seed: number) {
  let h = seed ^ Math.imul(x, 0x632be59b) ^ Math.imul(y, 0x85157af5)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function fbm(x: number, y: number, time: number, seed: number) {
  let sum = 0
  for (let octave = 0, amp = 0.5; octave < 5; octave++, amp *= 0.5) {
    const u = x + time * (0.14 + octave * 0.035),
      v = y - time * (0.11 + octave * 0.027)
    const a = Math.floor(u),
      b = Math.floor(v),
      tx = smooth(u - a),
      ty = smooth(v - b)
    const key = seed + octave
    sum +=
      amp *
      mix(
        mix(noise(a, b, key), noise(a + 1, b, key), tx),
        mix(noise(a, b + 1, key), noise(a + 1, b + 1, key), tx),
        ty
      )
    x *= 2.03
    y *= 2.03
  }
  return sum / (1 - 1 / 32)
}
export function nebula(pixels: Uint8ClampedArray, w: number, h: number, colors: RGB[], t: number) {
  const seed = colors.reduce(
    (s, [r, g, b]) => (Math.imul(s, 0x7f4a7c15) + (r << 16) + (g << 8) + b) | 0,
    0x4d595df4
  )
  const ramp = colors.map((rgb) => rgb.map(linear))
  for (let j = 0, k = 0; j < h; j++) {
    const y = j / Math.max(1, h - 1)
    for (let i = 0; i < w; i++, k += 4) {
      const x = i / Math.max(1, w - 1)
      const u = x + (fbm(x * 1.45 + 4.7, y * 1.45 - 2.3, t * 0.42, seed) * 2 - 1) * 0.22
      const v = y + (fbm(x * 1.45 - 8.1, y * 1.45 + 6.2, -t * 0.37, seed + 31) * 2 - 1) * 0.22
      const broad = fbm(u * 2.15, v * 2.15, t * 0.55, seed + 62)
      const ridge = 1 - Math.abs(fbm(u * 4.3 + 3.1, v * 4.3 - 5.4, -t * 0.78, seed + 93) * 2 - 1)
      const pos = clamp(0.5 + (broad - 0.5) * 1.45 + (ridge - 0.5) * 0.22) * (colors.length - 1)
      const ix = Math.floor(pos),
        left = ramp[ix],
        right = ramp[ix + 1] ?? left
      const light =
        (0.78 + 0.15 * ridge + 0.06 * (1 - broad)) * (0.94 - ((x - 0.5) ** 2 + (y - 0.5) ** 2) * 0.12)
      for (let c = 0; c < 3; c++) pixels[k + c] = channel(mix(left[c], right[c], pos - ix) * light)
      pixels[k + 3] = 255
    }
  }
}
