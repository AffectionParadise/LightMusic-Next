import { recoveredAttack, repeatedRelease } from './chorusReleases'
import { cadence } from './chorusCadence'
import { confirmWords, sungRelease } from './chorusWords'
import { phraseContext } from './chorusContext'
import { addDynamics } from './chorusEnvelope'
import type { Frame } from './chorus'
import type { LyricPlan } from './chorusLyrics'
import type { SongSection } from '../shared/songSections'

type Point = { time: number; features: number[] }
type Edge = Pick<SongSection, 'start' | 'end'>
type Rows = LyricPlan['rows']

// Ridge-regularized conditional logit, fitted offline on chorus-dynamics.
// In order: audio start, audio end, combined start, combined end.
// Recreate with chorus-cache.mjs --playback-cache --dynamics --calibrate.
// prettier-ignore
const coefficients = [
  [0.1504,-0.2241,-0.0877,0.0264,0.0964,0.0523,0.2085,0.1614,0.0511,-0.0269,-0.0428,-0.0709,0.0324,-0.1296,0.5718,0.0353,0.3414,0.0073,-0.0295,0.0826,0.2699,-0.0838,0.0143,0.0405,0.3196,0.1869,0.2246,0.2227,-0.2703,-0.0902,0.1793,0.1974,0.1554,0.4191,-0.0641,-0.0694,0.1115,0.0152,0.0376,-0.0062,0.0702,0.295,-0.0474,0.0743,-0.0724,-0.0234,0.099,0.0931,-0.0993,0.1495,0.0334,-0.2669,0.1717,0.0716,-0.3687,0.0479,-0.1606,0.0273,0.3326,0.0735,0.6269,0.071,-0.1568,-0.1743,-0.6289,-0.125,-0.4995,-0.5092,-0.0349,-0.0796,0.092,0.499,0.1092,0.6619,0.0616,0.0257,-0.0364,0.2617,-0.4679,0.1242,0.3182,0.0141,0.2177,-0.0195,-0.0758,-0.0029,0.0707,-0.1287,0.1445,-0.095,-0.0533,0.1075,0.0119,0.2263,-0.079,0.0911,-0.018,0.4538,0.053,-0.2627,0.0425,0.0787,-0.531,0.2263,0.0129,0.0596,0.079,-0.0551,-0.0926,0.1375,-0.4983,-0.0373,-0.0191,0.0331,-0.1778,0.0378,-0.1336,0.2171,0.0073,0.2015,-0.2429,0.202,-0.0366,0.1835,0.1302,-0.5156,0.3033,0.5155,-0.1731,0.2219,-0.0459,0.224,0.0456,0.4567,0.3494,0.542,0.1024,-0.2576,-0.0784,0.002,-0.1503,0.0811,0.1765,0.2995,-0.166,0.2964,-0.1481,0.172,0.0893,0.0473,0.0032,-0.6951,-0.5195,0.6997,-0.3838,0.3822],
  [-0.0718,-0.2235,-0.0302,-0.1369,0.1864,-0.0321,0.3672,-0.0674,0.0017,-0.0217,0.0289,-0.1049,0.0156,-0.1457,-0.0744,0.1275,0.4284,0.4068,-0.0032,-0.0241,0.0058,-0.0078,0.0394,0.0411,-0.0324,0.001,-0.1207,0.279,0.2469,0.0686,0.3755,0.371,0.3102,0.1706,0.0299,0.0886,0.0649,0.2116,0.1981,0.2895,0.1752,0.2231,0.0873,-0.0156,-0.0643,-0.0746,-0.0394,0.0237,-0.0102,0.3569,-0.1215,0.0091,-0.1829,0.2145,0.0932,0.2143,-0.0193,-0.0925,0.1302,-0.1858,0.4064,-0.1348,0.1006,0.0695,-0.2146,0.2198,-0.2035,0.1769,-0.3177,0.0695,-0.604,0.192,-0.5437,0.3639,0.0757,-0.1001,0.1249,0.0495,-0.0778,-0.1705,0.0695,-0.0345,0.051,0.0451,-0.2817,0.0972,-0.2548,-0.0121,-0.0016,-0.1179,0.0921,-0.1145,0.0546,-0.0864,0.0855,0.0738,0.3354,0.164,0.1205,-0.3617,0.0178,0.3476,-0.0175,-0.327,0.317,-0.1655,-0.1344,-0.1342,0.1074,0.0067,0.2414,0.0064,0.1799,0.2927,-0.2299,-0.0361,-0.0358,0.1968,0.0229,0.3086,0.0406,-0.1096,0.0817,-0.0838,-0.1565,-0.4455,0.0504,0.439,0.5131,-0.3222,-0.3687,0.5926,-0.3603,-0.0664,0.0659,0.1118,0.1848,0.2672,-0.1983,0.1052,-0.0441,-0.3051,0.0361,0.0442,-0.0187,-0.0175,-0.3765,0.186,0.2058,0.2862,-0.1177,-0.8541,0.1184,0.0072,0.3689,-0.7259],
  [0.269,-0.1973,-0.1574,-0.0116,0.0826,-0.0238,0.3464,0.112,0.0915,-0.0282,0.0703,-0.1286,0.1216,0.0069,0.3395,-0.0006,0.304,0.0378,-0.0259,0.0314,-0.0065,0.002,-0.008,0.1703,0.3434,0.0923,0.18,0.106,0.3113,0.1222,0.1599,0.1599,-0.1891,0.0345,-0.0834,0.119,0.1303,-0.1791,-0.0672,-0.0116,0.0173,0.1204,0.3626,-0.0599,-0.0911,0.0671,-0.0549,0.0664,0.1149,0.0274,0.173,-0.0063,0.1957,-0.0331,0.0177,0.1083,0.1293,0.3305,0.0895,-0.493,-0.1154,-0.1475,-0.0643,0.1222,-0.0203,-0.2187,0.0933,0.0188,-0.2076,0.0822,-0.1059,0.0178,0.121,-0.0171,0.4695,0.0521,-0.1483,-0.1348,-0.4187,-0.1515,-0.3811,-0.3556,-0.1082,-0.1024,-0.0078,0.391,-0.0007,0.4999,0.0437,0.097,0.0162,0.1925,-0.2559,0.1794,0.3206,0.044,0.1072,-0.0208,-0.0832,0.0752,-0.0042,-0.0785,0.0212,-0.0087,0.0125,0.0594,0.0439,0.1335,-0.0627,-0.0296,0.16,0.3849,0.4634,1.0016,0.1987,-0.2698,0.3915,-0.0281,0.4386,-0.0293,-0.1266,0.0832,0.1253,-0.4171,0.1276,0.0339,0.0234,0.1431,-0.0206,0.0061,0.0604,-0.2961,0.0105,-0.0229,0.0516,-0.1181,0.0891,-0.0306,0.1505,0.0198,0.1462,-0.0922,0.0281,0.0124,0.1505,0.0859,-0.3465,0.2407,0.6393,-0.0639,0.164,0.2685,0.4933,0.1366,0.2551,0.1897,0.3818,0.1073,-0.1083,0.2059,0.1575,-0.1246,0.0759,0.0563,0.3179,-0.0847,0.225,0.1233,0.2278,0.2062,0.2384,-0.0957,-0.5819,-0.5529,0.5858,-0.3764,0.1844],
  [0.2048,-0.2625,-0.0098,-0.2128,0.1378,0.1024,0.2178,0,0.0215,0.0826,0.1145,-0.0461,0.0523,-0.0961,-0.1358,0.0801,0.3337,0.4699,0.0344,0.0666,0.095,0.0582,-0.0346,0.0843,-0.0132,-0.0169,-0.0213,-0.0619,-0.0714,0.1983,0.0324,0.1632,-0.0172,-0.1006,-0.2824,0.1142,0.1921,0.1023,0.1131,0.1684,0.2793,0.1916,-0.0141,0.026,0.099,0.1354,0.2492,0.2042,0.1856,0.06,0.1541,0.0765,0.011,-0.0452,-0.0537,-0.0271,0.025,0.6961,0.7083,0.5508,-0.1987,-0.1685,-0.0375,0.2937,-0.1592,-0.0291,-0.061,0.175,0.0649,0.2328,-0.0039,-0.1049,0.0613,-0.1032,0.3553,-0.0863,0.0737,0.0615,-0.0865,0.0978,-0.0994,0.1219,-0.2363,-0.0042,-0.4822,0.2026,-0.3845,0.2941,0.0304,0.0326,0.1833,0.0463,-0.0732,-0.1539,0.1406,-0.0798,-0.0027,0.0528,-0.2023,0.0738,-0.2291,-0.0216,0.0096,0.0149,0.051,-0.0371,0.0001,-0.0266,-0.0515,0.0288,-0.1334,-0.1464,0.4945,1.0793,-0.0773,0.0869,0.1248,0.3509,0.1005,0.1002,-0.2291,-0.0099,0.2128,0.113,-0.2912,0.1803,-0.0991,-0.1024,-0.024,0.0869,-0.0153,0.0322,0.0276,0.1658,0.1996,-0.14,0.027,0.0194,0.0383,-0.003,0.2035,-0.0001,-0.0281,-0.0058,-0.0937,-0.1468,-0.3871,0.1034,0.381,0.3535,-0.2687,-0.1073,0.5794,0.0025,-0.1032,0.0431,-0.1244,-0.0164,0.0361,-0.149,-0.1204,0.1123,-0.1152,0.0572,0.032,-0.1135,-0.0056,-0.2364,0.2166,0.1275,0.204,-0.0395,-0.609,0.0206,-0.127,0.3146,-0.6886]
]
// A cross-take lyric match is more informative when the following
// line continues the phrase and the line before it changes.
function addPhrasing(features: number[], rows: Rows, release: boolean, a: number, b: number, time: number) {
  const direction = release ? -1 : 1,
    lag = b - a
  const smooth = (x: number) => Math.max(-1, Math.min(1, x))
  let repeat = 0,
    follow = 0,
    change = 0,
    phrase = 0,
    prior = 0,
    held = 0,
    length = 0
  for (const [j, l] of rows.entries()) {
    const t = release ? l.sungUntil : l.start
    if (Math.abs(t - time) > 2) continue
    const p = Math.max(0, 1 - Math.abs((time - t) * direction + 0.35) * 0.75)
    if (!p) continue
    const k = rows.findIndex(
      (r) => l.text === r.text && Math.abs((release ? r.sungUntil : r.start) - t - lag) < 1.5
    )
    if (k >= 0) {
      repeat = Math.max(repeat, p)
      if (rows[k + direction]?.text === rows[j + direction]?.text) follow = Math.max(follow, p)
      if (rows[k - direction]?.text !== rows[j - direction]?.text) change = Math.max(change, p)
      if (Math.abs(t - a) < 0.4) prior = Math.max(prior, p)
    }
    const rest = release
      ? (rows[j + 1]?.start ?? t + 6) - l.sungUntil
      : l.start - (rows[j - 1]?.sungUntil ?? 0)
    phrase = Math.max(phrase, p * smooth(rest / 2))
    held = Math.max(held, p * smooth((l.sungUntil - l.start - 3) / 3))
    length = Math.max(length, p * smooth((l.text.length - 5) / 6))
  }
  features.push(repeat, follow, change, phrase, prior, held, length)
}

// Half-second frames. Six context frames are used on each side
// for cross-take motion, one more for the brightness contrasts.
const radius = 15,
  span = radius + 6,
  context = span + 1
const maxShift = 5
// Candidate offsets run from outside the phrase towards its interior.
// Each observation covers one half second. Positive contrasts always
// mean the inside is louder than the outside, even at the release.
export function localGrid(
  frames: (Frame | undefined)[],
  ranges: Edge[],
  release: boolean,
  rows?: Rows
): Point[] | undefined {
  if (!ranges[0]?.end || !ranges[1]?.end || ranges[0].end - ranges[0].start < 12) return
  const column = release ? 'end' : 'start'
  const a = ranges[0][column],
    b = ranges[1][column]
  if (a === undefined || b === undefined) return
  const u = Math.round(2 * a),
    v = Math.round(2 * b),
    direction = release ? -1 : 1
  if (Math.min(u, v) < context + 3 || Math.max(u, v) + context + 3 >= frames.length) return
  const one = (k: number, j: number) => k + direction * j - (release ? 1 : 0)
  const smooth = (x: number) => Math.max(-1, Math.min(1, x))
  const energy = (k: number, j: number) => frames[one(k, j)]!.energy
  const width = frames[u]?.shape.length
  if (!width || width < 3) return
  for (const k of [u, v])
    for (let i = -context - 1; i <= context; i++) if (frames[k + i]?.shape.length !== width) return
  // Preserve exact, isolated cuts into silence or a different source.
  if ([u, v].every((k) => energy(k, 0) - energy(k, -1) > 8)) return
  if (rows && !release && !rows.some((l) => l.start < a + 5 && l.sungUntil > a - 5)) return
  const trace = (k: number) => {
    const out = []
    for (let j = -context; j < context; j++) {
      const f = frames[one(k, j)]!
      let high = 0
      for (let i = width - Math.floor(width / 3); i < width; i++) high += f.shape[i]
      out.push([f.energy, high / Math.floor(width / 3)])
    }
    return out
  }
  const x = trace(u),
    y = trace(v)
  // A flat sound gives no local timing evidence.
  if (x.every(([db, h]) => db === x[0][0] && h === x[0][1])) return
  const diff = (x: number[][], i: number, n: number, c = 0) => {
    let total = 0
    for (let j = 0; j < n; j++) total += x[i + context + j][c] - x[i + context - 1 - j][c]
    return total / n
  }
  const contour = (k: number, i: number, n: number) => {
    let change = 0
    for (let j = 0; j < width; j++) {
      let d = 0
      for (let m = 0; m < n; m++) d += frames[one(k, i + m)]!.shape[j] - frames[one(k, i - m - 1)]!.shape[j]
      change += d * d
    }
    return Math.min(2, (Math.sqrt(change / width) / n) * 3)
  }
  const cross: number[] = []
  for (let i = -span; i < span; i++) {
    const p = frames[one(u, i)]!.shape,
      q = frames[one(v, i)]!.shape
    let sum = 0
    for (let j = 0; j < width; j++) sum += (p[j] - q[j]) ** 2
    cross.push(Math.min(2, (sum / width) * 4))
  }
  // Compare movement after subtracting each local mix. Similar levels
  // alone also match repeated backing tracks and long sustained chords.
  const motion: number[] = []
  const center = (k: number) => {
    const baseline = new Float64Array(width)
    for (let j = -span; j < span; j++) {
      const a = frames[one(k, j)]!.shape
      for (let m = 0; m < width; m++) baseline[m] += a[m] / (2 * span)
    }
    return baseline
  }
  const first = center(u),
    other = center(v)
  for (let i = -span; i < span; i++) {
    const p = frames[one(u, i)]!.shape,
      q = frames[one(v, i)]!.shape
    let xx = 0,
      yy = 0,
      xy = 0
    for (let j = 0; j < width; j++) {
      const a = p[j] - first[j],
        b = q[j] - other[j]
      xx += a * a
      yy += b * b
      xy += a * b
    }
    motion.push(xy / Math.sqrt(Math.max(0.001, xx * yy)))
  }
  const positions = rows?.filter((l) => l.start < a + 10 && l.sungUntil > a - 11)
  const anchored = positions?.some((l) => Math.abs((release ? l.end : l.start) - a) < 0.03)
  const timed = positions?.some((l) => l.timed && Math.abs((release ? l.end : l.start) - a) < 0.03)
  const nearby = rows?.filter((l) => l.start <= a + 12 && (l.start >= a - 12 || l.sungUntil >= a - 8))
  const extend = phraseContext(frames, u, v, release, radius)
  const points = []
  for (let i = -radius; i <= radius; i++) {
    const time = (u + direction * i) / 2
    const offset = direction * (time - a)
    // Offset prior, short and sustained contrasts, timbre change and
    // disagreement between takes on either side of this candidate.
    const features = [
      offset / 2,
      Math.abs(offset),
      Math.log(1 + offset * offset * 4),
      Math.max(0, 1 - Math.abs(offset) * 1.8)
    ]
    for (const w of [x, y])
      features.push(
        smooth(diff(w, i, 1) / 5),
        smooth(diff(w, i, 3) / 5),
        smooth(diff(w, i, 6) / 5),
        smooth(diff(w, i, 4, 1) * 5)
      )
    features.push(contour(u, i, 4), contour(v, i, 4))
    let shared = 0
    for (let k = 0; k < 4; k++) shared += cross[i + span - 1 - k] - cross[i + span + k]
    features.push(shared / 4)
    // A short rest before the downbeat is not the downbeat itself.
    for (const w of [x, y]) {
      const d = (k: number) => smooth(diff(w, i + k, 2) / 4)
      features.push(d(-2), d(1), d(2), smooth(diff(w, i, 1, 1) * 5))
    }
    features.push(contour(u, i - 2, 3), contour(u, i + 2, 3))
    const contrast = (i: number) =>
      cross[i + span - 2] + cross[i + span - 1] - cross[i + span] - cross[i + span + 1]
    features.push(contrast(i - 2) / 2, contrast(i + 2) / 2)

    if (positions) {
      let here = 0,
        early = 0,
        late = 0,
        bound = 0,
        word = 0
      for (const l of positions) {
        const edge = release ? l.end : l.start
        const relative = (time - edge) * direction
        here = Math.max(here, Math.max(0, 1 - Math.abs(relative) * 1.5))
        early = Math.max(early, Math.max(0, 1 - Math.abs(relative + 0.5) * 1.5))
        late = Math.max(late, Math.max(0, 1 - Math.abs(relative - 0.5) * 1.5))
        if (l.timed) {
          bound = Math.max(bound, Math.max(0, 1 - Math.abs(relative)))
          word = Math.max(word, Math.max(0, 1 - Math.abs(time - (release ? l.sungUntil : l.start))))
        }
      }
      features.push(
        here,
        early,
        late,
        bound,
        word,
        anchored ? offset : 0,
        timed ? offset : 0,
        timed ? Math.abs(offset) : 0,
        anchored ? Math.abs(offset) : 0
      )
    }
    // Local agreement before and after a possible pickup, then the
    // first take’s individual attacks, decays and high band changes.
    const drift = (i: number, w: number) => {
      let sum = 0
      for (let j = 0; j < w; j++) sum += motion[span + i + j] - motion[span - 1 + i - j]
      return sum / w
    }
    for (const j of [-3, -2, -1, 0, 1, 2, 3]) features.push(drift(i + j, 3))
    const db = (j: number) => frames[one(u, i + j)]!.energy
    for (const j of [-4, -3, -2, -1, 0, 1, 2, 3, 4]) features.push(smooth((db(j) - db(j - 1)) / 6))
    for (const j of [-4, -2, 0, 2, 4]) features.push(smooth(diff(x, i + j, 3, 1) * 5))
    if (nearby) {
      // Distinguish a word ending from the rest before the next line.
      let from = 10,
        until = 10,
        near = 10,
        crossing = 0
      for (const l of nearby) {
        if (l.start <= time) from = Math.min(from, time - l.start)
        if (l.start > time) until = Math.min(until, l.start - time)
        near = Math.min(near, Math.abs(time - l.start))
        if (l.timed) crossing = Math.max(crossing, Math.min(1, time - l.start, l.sungUntil - time))
      }
      features.push(smooth(from / 4), smooth(until / 4), smooth(near / 3), smooth(near), crossing)
    }
    addDynamics(features, frames, [one(u, i), one(v, i)], release)
    if (rows) addPhrasing(features, rows, release, a, b, time)
    extend(features, i)
    points.push({ time, features })
  }
  return points
}
export function weightsFor(grid: Point[], coeff: number[]) {
  const scores = grid.map(({ features }) => features.reduce((sum, f, j) => sum + f * coeff[j], 0))
  const top = Math.max(...scores)
  const raw = scores.map((x) => Math.exp(x - top))
  const norm = raw.reduce((s, x) => s + x, 0)
  return raw.map((x) => x / norm)
}
function estimate(grid: Point[] | undefined, coeff: number[], pair: Edge[], rows?: Rows, release = false) {
  const base = release ? pair[0].end! : pair[0].start
  if (!grid) return base
  const weights = weightsFor(grid, coeff)
  const clamp = (x: number) =>
    Math.round(1000 * Math.min(base + maxShift, Math.max(base - maxShift, x))) / 1000
  // Maximize probability within one second (half weight at the
  // edges of the window). Prefer the median when peaks nearly tie.
  let sum = 0
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i]
    if (sum + w >= 0.5) {
      const median = grid[i].time + (grid[1].time - grid[0].time) * ((0.5 - sum) / w - 0.5)
      let best = -1,
        peak = 0,
        localMass = 0,
        local = base,
        mode = grid[i].time
      for (let j = 2; j < weights.length - 2; j++) {
        const mass = weights[j - 2] + weights[j + 2] + 2 * (weights[j - 1] + weights[j] + weights[j + 1])
        const val = mass - 0.06 * Math.abs(grid[j].time - median)
        if (Math.abs(grid[j].time - base) <= 1.5 && mass > localMass) {
          localMass = mass
          local = grid[j].time
        }
        if (val > best) {
          peak = mass
          best = val
          mode = grid[j].time
        }
      }
      // Two separated peaks: keep the one near the acoustic anchor
      // if the wider optimum also disagrees with the median.
      // A short hook may have only one more line after a dip. Keep
      // the later maximum if trimming would leave barely 12 seconds.
      const short = release && local < base && mode > base && local - pair[0].start < 14
      if (
        !rows &&
        !short &&
        Math.abs(mode - median) > 2 &&
        Math.abs(mode - base) > 1.75 &&
        localMass > 0.85 * peak
      )
        return clamp(local)
      // Do not clip a distant second peak to the search limit: this
      // puts the marker between two different phrases.
      if (
        mode > base + maxShift &&
        localMass > 0.55 * peak &&
        (release ? Math.abs(median - base) < 2 : !rows && Math.abs(local - base) < 1)
      )
        return clamp(local)
      // A whole last word or held syllable would be lost. Require a
      // second acoustic peak after the word, before a clear break.
      if (
        rows &&
        release &&
        mode < base - 3 &&
        local > base &&
        localMass > 0.33 * peak &&
        sungRelease(rows, pair)
      )
        return clamp(local)
      return clamp(mode)
    }
    sum += w
  }
  return base
}

// In a direct reprise the second performance can stay loud while
// the first decays into a break. Follow a sustained, gradual fade to
// its first trough, never a transient dip in both performances.
function releaseTail(frames: (Frame | undefined)[], parts: SongSection[]) {
  const [a, b] = parts
  if (
    !a?.end ||
    !b?.end ||
    a.end - a.start < 24 ||
    Math.abs(a.end - a.start - b.end + b.start) > 1 ||
    b.start - a.end < 10
  )
    return
  const k = Math.round(2 * a.end),
    l = Math.round(2 * b.end)
  const mean = (k: number, n = 3) => {
    let v = 0
    for (let i = 0; i < n; i++) v += frames[k + i]?.energy ?? NaN
    return v / n
  }
  const first = mean(k - 6, 6),
    next = mean(l - 6, 6)
  if (!(
    Math.abs(first - next) < 3 &&
    mean(k) > first - 2 &&
    mean(l + 4, 6) > next - 2 &&
    mean(k + 4, 4) < mean(k) - 2
  ))
    return
  const middle = mean(k + 3)
  if (
    mean(k) < first &&
    mean(k) > first - 1.5 &&
    middle < first - 3 &&
    middle > first - 7 &&
    mean(k + 6) < middle - 2 &&
    mean(k + 9) < first - 8
  ) {
    let valley = k + 6
    for (let i = k + 7; i <= k + 10; i++) if (mean(i, 1) < mean(valley, 1)) valley = i
    if (mean(valley + 2, 2) > mean(valley, 1) + 2 && mean(valley, 1) > first - 14) return valley / 2
  }
  if (mean(k, 2) > first - 1.5 && mean(k, 2) - mean(k + 2, 2) > 1) return (k + 1) / 2
}
// A synchronized hard stop in the backing shortly after both timed
// vocals end is not a reason to stretch the words to the stop.
function pairedStop(frames: (Frame | undefined)[], pair: SongSection[], rows: Rows) {
  const ends = pair.map((p) => p.end!)
  if (!ends.every((t) => rows.some((l) => l.timed && Math.abs(l.sungUntil - t) < 0.03))) return false
  return [1, 2, 3].some((j) =>
    ends.every((t) => {
      const i = Math.round(2 * t) + j
      const before = frames[i - 1],
        after = frames[i]
      return before && after && before.energy - after.energy > 8
    })
  )
}

// In a long opening refrain the hard downbeat and last accent can
// both be several frames inside the phrase. Preserve an independently
// resolved pair of troughs if they bracket a full rise and fall.
function bracketedPickup(frames: (Frame | undefined)[], part: SongSection) {
  if (!part.end || part.end - part.start < 34 || part.start > frames.length * 0.1) return false
  const a = Math.round(part.start * 2),
    b = Math.round(part.end * 2) - 1
  const db = (i: number) => frames[i]?.energy ?? NaN
  const quiet = (k: number) => db(k) < Math.min(db(k - 1), db(k + 1)) && db(k + 1) - db(k) > 3
  return quiet(a) && quiet(b) && db(a + 4) - db(a) > 8 && db(b - 5) - db(b) > 6
}

// A paired step between two stable levels resolves the boundary
// exactly. Avoid rounding a clear cut into a neighbouring frame.
function steppedEdge(frames: (Frame | undefined)[], pair: SongSection[], edge: 'start' | 'end') {
  for (let j = -2; j <= 2; j++) {
    if (
      pair.every((p) => {
        const k = Math.round(2 * p[edge]!) + j
        const db = (i: number) => frames[k + i]?.energy ?? NaN
        return (
          (edge === 'end' ? 1 : -1) * (db(-1) - db(0)) >= 5 &&
          Math.abs(db(-2) - db(-1)) < 0.1 &&
          Math.abs(db(0) - db(1)) < 0.1
        )
      })
    )
      return (Math.round(2 * pair[0][edge]!) + j) / 2
  }
}

// A momentary dropout in the other performance is poor evidence
// for extending the first. Preserve the shorter correction window.
function dropout(frames: (Frame | undefined)[], end: number) {
  const k = Math.round(2 * end)
  for (let i = k + 1; i <= k + 10; i++) {
    const low = frames[i]?.energy
    if (
      low !== undefined &&
      Math.min(frames[i - 1]?.energy ?? low, frames[i + 1]?.energy ?? low) - low > 14
    )
      return true
  }
  return false
}

// A quiet answer can follow a breath where the two arrangements
// separate. Require a closing drop in the reprise, a new attack in
// the first performance and loss of upper harmonics after that note.
function detachedAnswer(frames: (Frame | undefined)[], anchors: SongSection[]) {
  const [a, b] = anchors
  if (
    !a?.end ||
    !b?.end ||
    a.end - a.start < 30 ||
    b.start - a.end < 12 ||
    a.start < frames.length * 0.1 ||
    a.start > frames.length * 0.22
  )
    return
  const db = (i: number) => frames[i]?.energy ?? NaN
  const mean = (i: number, n: number) => {
    let total = 0
    for (let j = 0; j < n; j++) total += db(i + j)
    return total / n
  }
  const high = (k: number) => {
    const x = frames[k]?.shape
    if (!x || x.length < 3) return NaN
    let total = 0
    for (let j = Math.ceil((x.length * 2) / 3); j < x.length; j++) total += x[j]
    return total / Math.floor(x.length / 3)
  }
  const exit = Math.round(a.end * 2),
    other = Math.round(b.end * 2)
  if (!(
    mean(other - 6, 6) - mean(other + 2, 6) > 6 &&
    mean(exit - 6, 4) - mean(exit - 1, 2) > 4 &&
    mean(exit + 1, 6) - mean(exit - 1, 2) > 4
  ))
    return
  const i = Math.round(a.start * 2),
    j = Math.round(b.start * 2)
  // Do not trim an ordinary weak entrance. Look for the same
  // breath in the two takes, followed by a sustained first note.
  let head = 0
  for (let k = 4; k <= 10; k++) {
    if (
      db(i + k) - db(i + k - 1) > 4 &&
      mean(i + k, 4) > db(i + k - 1) + 4 &&
      db(j + k - 1) < Math.min(db(j + k - 2), db(j + k)) &&
      mean(j + k, 4) > db(j + k - 1)
    ) {
      head = i + k
      break
    }
  }
  if (!head) return
  for (let k = exit + 6; k <= exit + 14; k++) {
    const prior = (high(k - 3) + high(k - 2) + high(k - 1)) / 3
    const after = (high(k) + high(k + 1) + high(k + 2)) / 3
    // A single low frame followed by a timbre change can otherwise
    // pull this edge one frame into the sustained note.
    const quiet = mean(k - 6, 4) - Math.max(db(k - 2), db(k - 1)) > 3
    if (prior > after + 0.14 && quiet && mean(k, 6) < mean(exit + 1, 6) - 2)
      return { start: head / 2, end: k / 2 }
  }
}

// Work on copies. A display correction must never change which
// passages count as a pair or accumulate over later lyric updates.
export function refineTimes(
  frames: (Frame | undefined)[],
  parts: SongSection[],
  rows?: Rows,
  anchors = parts,
  timed: SongSection[] = []
) {
  if (parts.length < 2) return parts
  const answer = detachedAnswer(frames, anchors)
  return parts.map((part, i) => {
    if (
      !i &&
      answer &&
      part.end &&
      Math.abs(part.start - anchors[0].start) < 1 &&
      Math.abs(part.end - anchors[0].end!) < 1 &&
      answer.end <= parts[1].start
    ) {
      return { ...part, ...answer }
    }
    if (
      !part.end ||
      (part.start === anchors[i]?.start && part.end === anchors[i]?.end && bracketedPickup(frames, part))
    )
      return part
    const other = parts[i === 0 ? 1 : 0]
    const pair = [part, other]
    const index = rows ? 2 : 0
    const attack = localGrid(frames, pair, false, rows)
    let start = estimate(attack, coefficients[index], pair, rows)
    if (attack && !rows) {
      if (!i) start = recoveredAttack(frames, parts, start) ?? start
      start = steppedEdge(frames, pair, 'start') ?? start
    }
    // Preserve the lyric cue when several independent short takes
    // cannot be put on the same timeline as the longer audio pair.
    if (
      rows &&
      parts.length >= 4 &&
      anchors.length === 2 &&
      Math.abs(start - part.start) <= 0.5 &&
      anchors.every((r) => Math.abs(r.start - part.start) > 5) &&
      rows.some((l) => Math.abs(l.start - part.start) < 0.03)
    )
      start = part.start

    const releaseGrid = localGrid(frames, pair, true, rows)
    let end = estimate(releaseGrid, coefficients[index + 1], pair, rows, true)
    if (
      i === 0 &&
      anchors[0]?.end &&
      Math.abs(anchors[0].start - part.start) < 2 &&
      Math.abs(anchors[0].end - part.end) < 3
    ) {
      const tail = releaseTail(frames, anchors)
      // Word times already account for short releases. Extend only
      // a fade beyond the last word when no new line intervenes.
      if (tail && (!rows || tail > part.end)) {
        const next = rows?.find((l) => l.start >= part.end! && l.start < tail)
        end = next ? Math.min(end, next.start) : Math.max(end, tail)
      }
    }
    if (releaseGrid && !rows && other.end) {
      if (end > part.end + 1.5 && dropout(frames, other.end)) end = part.end + 1.5
      if (!i) end = repeatedRelease(frames, parts) ?? end
      end = steppedEdge(frames, pair, 'end') ?? end
    }
    if (rows && end > part.end && pairedStop(frames, pair, rows)) end = part.end
    if (rows && i === 0) {
      const confirmed = confirmWords(frames, rows, parts, anchors, { start, end })
      const revised = cadence(frames, rows, parts, anchors, timed, confirmed)
      start = revised.start
      end = revised.end
    }
    // Preserve adjoining repeats, including a shared lyric boundary.
    const previous = parts[i - 1]?.end
    const safeStart =
      previous !== undefined && (part.start - previous <= 3 || start - previous < maxShift + 1.5)
        ? part.start
        : start
    const next = parts[i + 1]
    const safeEnd = next && (next.start - part.end <= 3 || next.start - end < 1.5) ? part.end : end

    if (safeEnd - safeStart < 12 || (part.start === safeStart && part.end === safeEnd)) return part
    return {
      ...part,
      start: safeStart,
      end: safeEnd,
      estimate: rows ? ('combined' as const) : part.estimate
    }
  })
}
