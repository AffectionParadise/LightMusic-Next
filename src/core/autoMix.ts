import type { Line } from './lyrics'
import type { Prefs, Track } from '../shared/model'
import type { SongSection } from '../shared/songSections'
import { clamp, loudness, type MixFeatures } from './mixAnalysis'

export type MixKind = 'gapless' | 'beat' | 'bars' | 'beats' | 'playOut' | 'reverb' | 'crossfade'
export type MixDecision = {
  kind: MixKind
  exit: number
  entry: number
  seconds: number
  rate: number
  glide: boolean
  pivot: number
  gain: number
  recoverDb?: number
  release: number
  score: number
  clash: number
  stems?: [string, string]
  lead?: number
  beat: number
}
export type MixDevice = { id: string; index: number; name: string; mib: number }
export function selectedMixDevice(devices: MixDevice[], key: string) {
  return key
    ? devices.find((d) => d.id === key)
    : devices.slice().sort((a, b) => b.mib - a.mib || a.index - b.index)[0]
}
export type MixRejection = 'signal' | 'window' | 'silence' | 'grid' | 'protection' | 'voices' | 'collision'
export type MixTrace = {
  tried: number
  rejected: Partial<Record<MixRejection, number>>
  top: Pick<MixDecision, 'kind' | 'score' | 'seconds' | 'clash' | 'exit' | 'entry' | 'rate'>[]
  sync?: 'tempo' | 'deviation' | 'grid'
}
export function mixTrace(): MixTrace {
  return { tried: 0, rejected: {}, top: [] }
}
export type NeuralWindow = { pcm: [Int16Array, Int16Array]; weights: Uint8Array }
export function windowStamp(plan: MixDecision) {
  return [plan.kind, plan.exit, plan.entry, plan.seconds, plan.rate, plan.pivot, plan.lead ?? 0].join('/')
}
export type MixView = {
  neural?: boolean
  trace?: MixTrace
  providers?: string[]
  session: number
  key: string
  status: 'analyzing' | 'preloadFailed' | 'unavailable' | 'ready' | 'unsupported' | 'late'
  plan?: MixDecision
  fallbackFade?: { duration: number; offset: number }
  bpm?: number[]
  models?: string[]
  analysis?: import('./foliaAnalysis').FoliaFeatures
}
export function validMixMirror(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 255 &&
    /^https:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[a-z0-9_-]+)*$/i.test(value)
  )
}
const credit =
  /^(?:歌词|作词|作詞|词曲|曲|词|作曲|编曲|編曲|混音|监制|制作人?|鸣谢|和声|配唱|录音|演唱|歌手|歌曲名|出品|发行|原唱|吉他|贝斯|母带|lyrics?|composer|produced by|written by)(?:[ ：:]|$)/iu
export function addLyrics(f: MixFeatures, lines: Line[], title = '') {
  const vocals = f.vocals.slice()
  // Credit text isn't sung, but some performances begin under the credits.
  // Retain weak uncertainty for the opening only when a stem isn't available.
  if (
    !f.models.includes('MDX-Net') &&
    lines.some((l) => l.time >= 0 && l.time < 16 && credit.test(l.text.trim()))
  ) {
    for (let i = Math.floor(f.head * 10); i < Math.min(vocals.length, 160); i++)
      if (f.levels[i] > -52) vocals[i] = Math.max(vocals[i], 0.48)
  }
  for (const [i, line] of lines.entries()) {
    const text = line.text.trim()
    if (line.time < 0 || line.kind || !text || credit.test(text)) continue
    if (
      line.time < 3 &&
      (/\s[-–—]\s/.test(text) ||
        credit.test(lines[i + 1]?.text.trim() || '') ||
        (title === text && lines[i + 1]?.time > 6))
    )
      continue
    const next = lines[i + 1]?.time ?? Infinity
    const wordEnd = line.words.reduce((latest, w) => Math.max(latest, w.endTime), line.time)
    // A format conversion may preserve only the first word's timestamp.
    // Do not treat a fragment shorter than a syllable per word as a complete line.
    const truncated = wordEnd - line.time < 0.65 && text.replace(/\s/g, '').length >= 5
    const explicit = wordEnd > line.time && !truncated ? wordEnd : line.endTime
    const end = Math.min(
      next,
      explicit ?? Infinity,
      line.time +
        (line.words.length && !truncated ? 30 : !Number.isFinite(next) && f.tail - line.time <= 7 ? 7 : 5)
    )
    // A loud live ending may contain backing vocals or crowd responses
    // just after the final word. Treat only a continuous tail as uncertain.
    if (!Number.isFinite(next) && !f.models.includes('MDX-Net') && end < f.tail && f.tail - end < 3.5) {
      for (let j = Math.floor(end * 10); j < f.tail * 10 && f.levels[j] > f.level - 12; j++)
        vocals[j] = Math.max(vocals[j], 0.56)
    }
    for (
      let j = Math.max(0, Math.floor(line.time * 10));
      j < Math.min(vocals.length, end * 10, Math.ceil(f.tail * 10));
      j++
    ) {
      if (f.levels[j] > Math.max(-58, f.level - 27)) vocals[j] = 1
    }
  }
  return { ...f, vocals }
}

export function sameAlbum(a: Track, b: Track) {
  if (a.id === b.id) return false
  if (a.releaseId && b.releaseId && a.source === b.source)
    return a.releaseId === b.releaseId && a.releaseId !== '0'
  const title = a.album?.trim()
  const artist = a.albumArtist || a.artist
  return (
    !!title &&
    !/^(unknown( album)?|未知专辑|未知)$/i.test(title) &&
    title === b.album?.trim() &&
    !!artist &&
    artist === (b.albumArtist || b.artist)
  )
}

function harmony(a: number, b: number) {
  if (a < 0 || b < 0) return 0
  const d = Math.abs((a % 12) - (b % 12))
  return a === b ? 2 : d === 0 || d === 1 || d === 11 ? 1 : -Math.min(4, Math.min(d, 12 - d) * 0.8)
}
function db(f: MixFeatures, start: number, seconds: number) {
  const local = loudness(
    f.levels.slice(Math.max(0, Math.floor(start * 10)), Math.ceil((start + seconds) * 10))
  )
  return local < -55 ? f.level : f.level * 0.3 + local * 0.7
}
const prior = { gapless: 0, beat: 0, bars: -3, beats: -3, playOut: -5, reverb: -8, crossfade: -9 }

// A global BPM cannot tell whether both recordings keep time at the join.
// Match the slower pulse train to the faster one (including half time), then
// fit a small offset and rate correction to the observed, shared region.
function align(
  a: MixFeatures,
  b: MixFeatures,
  exit: number,
  entry: number,
  seconds: number,
  rate: number,
  p: Prefs
) {
  const left = a.beatTimes,
    right = b.beatTimes
  if (!left || !right) return { exit, rate }
  const A = left.filter((t) => t >= exit - 0.06 && t <= exit + seconds + 0.06).map((t) => t - exit)
  const B = right
    .filter((t) => t >= entry - 0.06 && t <= entry + seconds * rate + 0.06)
    .map((t) => (t - entry) / rate)
  if (A.length < 3 || B.length < 3) return
  const start = Math.max(A[0], B[0]),
    end = Math.min(A.at(-1)!, B.at(-1)!)
  const period = Math.max(60 / a.outro.bpm, 60 / b.intro.bpm / rate)
  if (end - start < Math.max(period * 1.8, (seconds - Math.max(0, b.head - entry) / rate) * 0.54)) return
  const slower = a.outro.bpm < b.intro.bpm * rate
  const small = slower ? A : B,
    large = slower ? B : A
  const pairs = []
  let index = 0
  for (const t of small) {
    if (t < start - 0.08 || t > end + 0.08) continue
    while (index + 1 < large.length && Math.abs(large[index + 1] - t) < Math.abs(large[index] - t)) index++
    const x = slower ? large[index] : t,
      y = slower ? t : large[index]
    if (Math.abs(y - x) > 0.11) return
    pairs.push({ x, d: y - x })
  }
  if (pairs.length < 3 || pairs.length < (0.78 * (end - start)) / period) return
  let mx = 0,
    md = 0
  for (const { x, d } of pairs) {
    mx += x
    md += d
  }
  mx /= pairs.length
  md /= pairs.length
  let xx = 0,
    xd = 0
  for (const { x, d } of pairs) {
    xx += (x - mx) ** 2
    xd += (x - mx) * (d - md)
  }
  const slope = p.mixStretch && pairs.length >= 6 ? clamp(xd / Math.max(0.01, xx), -0.008, 0.008) : 0
  const fitted = clamp(rate / (1 + slope), 1 - p.mixDeviation / 100, 1 + p.mixDeviation / 100)
  // Refit the intercept at native speed when the *entire* overlap would
  // drift by at most 12 ms. Centering the residual splits it between ends
  // and keeps very short joins out of the pitch stretcher's startup path.
  const ratio = Math.abs(fitted - 1) * seconds <= 0.012 ? 1 : fitted
  const shift = clamp(md - (rate / ratio - 1) * mx, -0.06, Math.min(0.06, a.duration - exit - seconds))
  if (pairs.some(({ x, d }) => Math.abs(d - shift - x * (rate / ratio - 1)) > 0.055)) return
  // A local run of double detections can pass a one-way nearest-beat
  // fit while leaving every other beat unmatched on the opposite deck.
  // Require coverage both ways at 1:1. Half/double-time pairs intentionally
  // have extra subdivisions on the faster side.
  const pulseRatio = a.outro.bpm / (b.intro.bpm * ratio)
  if (pulseRatio > 0.8 && pulseRatio < 1.25) {
    let j = 0
    for (const t of large) {
      if (t < start - 0.055 || t > end + 0.055) continue
      while (j + 1 < small.length && Math.abs(small[j + 1] - t) < Math.abs(small[j] - t)) j++
      const x = slower ? t : small[j],
        y = slower ? small[j] : t
      if (Math.abs(y - shift - (x * rate) / ratio) > 0.055) return
    }
  }
  return { exit: exit + shift, rate: ratio }
}

export function planAutoMix(
  a: MixFeatures,
  b: MixFeatures,
  p: Prefs,
  album = false,
  sections: SongSection[] = [],
  previous?: MixKind,
  trace?: MixTrace
): MixDecision | undefined {
  function reject(reason: MixRejection, n = 1) {
    if (trace && n) trace.rejected[reason] = (trace.rejected[reason] ?? 0) + n
  }
  if (Math.min(a.tail - a.head, b.tail - b.head) < 8 || Math.min(a.level, b.level) < -65) {
    if (trace) trace.tried++
    reject('signal')
    return
  }
  const base = {
    rate: 1,
    glide: false,
    pivot: 0.5,
    entry: 0,
    exit: a.duration,
    gain: 1,
    release: 2,
    score: 0,
    clash: 0,
    beat: 0,
    seconds: 0
  }
  if (p.mixAlbum && album && a.duration - a.tail + b.head < 0.4) {
    const plan: MixDecision = { ...base, kind: 'gapless' }
    if (trace) {
      trace.tried = 1
      trace.top = [plan]
    }
    return plan
  }
  const choices: MixDecision[] = []
  const dj = p.mixStyle === 'dj',
    natural = p.mixStyle === 'natural'
  const limit = Math.min(p.mixMax, a.duration * 0.45, b.duration * 0.45, natural ? 10 : Infinity)
  const A = a.outro,
    B = b.intro
  const fullBeat = A.bpm > 0 ? 60 / A.bpm : 0
  const protection = p.mixProtect
    ? Math.max(
        0,
        ...sections
          .filter((s) => s.kind !== 'vocal' && s.start < a.tail)
          .map((s) => Math.min(a.tail, s.end ?? s.start + 12))
      )
    : 0
  const start = p.mixSkipIntro ? b.head : 0
  const clashWeight = p.mixVocals ? 1 : 0
  function offer(kind: MixKind, exit: number, entry: number, seconds: number, rate = 1) {
    if (trace) trace.tried++
    if (
      seconds > limit + 0.01 ||
      seconds < (kind === 'playOut' || kind === 'reverb' ? 0.18 : 0.65) ||
      exit < Math.max(a.duration * 0.5, a.tail - 60) ||
      exit + seconds > a.duration + 0.04 ||
      entry < 0 ||
      entry + seconds * rate > b.duration * 0.65 ||
      entry > (p.mixSkipIntro ? b.duration * 0.4 : 0.08)
    )
      return reject('window')
    const synchronized = kind === 'beat' || kind === 'bars' || kind === 'beats'
    if (synchronized) {
      const fit = align(a, b, exit, entry, seconds, rate, p)
      if (!fit) return reject('grid')
      exit = fit.exit
      rate = fit.rate
    }
    // Alignment may move both clocks. A beat match must still have sound
    // on deck A when smartBlend hands over midway through B's audible part.
    const lead = Math.max(0, b.head - entry) / rate
    if (seconds - lead - Math.max(0, exit + seconds - a.tail) < 0.11) return reject('silence')
    if (synchronized && (lead > 0.6 * seconds || exit + (seconds + lead) / 2 >= a.tail))
      return reject('silence')
    const trim = Math.max(0, a.tail - exit - seconds)
    if (trim > (dj ? 16 : 6) || (p.mixProtect && exit + seconds < protection - 0.05))
      return reject('protection')
    let quiet = 0
    let clash = 0,
      last = 0,
      crowd = 0,
      lost = 0
    for (let i = 0; i < seconds * 10; i++) {
      const x = Math.floor(exit * 10 + i),
        y = Math.floor(entry * 10 + i * rate)
      const va = a.vocals[x] || 0,
        vb = b.vocals[y] || 0
      quiet = a.levels[x] < -65 && b.levels[y] < -65 ? quiet + 1 : 0
      if (quiet >= 3) return reject('silence')
      if (va > 0.6) last = i / 10
      // Spectral activity alone cannot prove two singers overlap.
      const evidence = Math.min(va, vb)
      clash += 0.1 * (evidence > 0.45 && Math.max(va, vb) > 0.5 ? evidence : 0) * clashWeight
      if (a.levels[x] > a.level && b.levels[y] > b.level) crowd++
    }
    for (let i = Math.ceil((exit + seconds) * 10); i < a.vocals.length; i++) if (a.vocals[i] > 0.6) lost++
    for (let i = 0; i < entry * 10; i++) if (b.vocals[i] > 0.6) lost++
    if (p.mixVocals && (lost > 2 || clash > 1.001)) return reject('voices')
    const localA = db(a, Math.max(0, exit + seconds - 10), 10),
      localB = db(b, entry, 8)
    const diff = localA - localB
    const correction = p.mixLevel ? clamp(diff, -6, 6) : 0
    // A naturally fading outro is a good reference at entry, but too quiet
    // once the next track takes over. Recover in dB, never above unity.
    // Smoothstep has a maximum derivative of 1.5, hence at most 1 dB/s.
    const recoverDb = Math.max(0, Math.min(-correction, a.level - localA - 1, (seconds - lead) / 1.5))
    const pivot = p.mixVocals ? clamp((last - lead) / (seconds - lead) + 0.06, 0.5, 0.9) : 0.5
    const glide =
      p.mixGlide &&
      p.mixStretch &&
      // Near unity, moving the live deck off 1x switches Chromium's pitch
      // preserver mid-overlap. Hold the matched ratio on B instead and
      // let smartBlend glide it to unity once A has faded completely.
      Math.abs(rate - 1) > 0.015 &&
      (1.5 * Math.abs(Math.log(rate))) / seconds <= 0.01 &&
      Math.abs(1 / rate - 1) * 100 <= p.mixDeviation
    const boundary = a.sections.some((t) => Math.abs(exit - t) < 0.65) ? 1.5 : 0
    const key = harmony(a.key, b.key)
    const score =
      prior[kind] +
      (kind === previous ? -3 : 0) +
      boundary +
      (synchronized ? (dj ? 3 : 0) + (kind === 'beat' ? key : key * 0.25) : 0) -
      (natural && synchronized ? 7 : 0) -
      Math.abs(rate - 1) * 50 -
      clash * 1.5 -
      (crowd > seconds * 5 ? 3 : 0) -
      Math.max(0, Math.abs(diff) - 3) * 0.35 -
      Math.abs(correction) * 0.1 -
      trim * 0.45 -
      Math.max(0, entry - b.head) * 0.25 -
      Math.max(0, protection - exit - seconds * pivot) * 1.3 +
      Math.min(1.8, seconds / 8) -
      (synchronized && seconds < 3 ? 3 : 0) -
      (seconds - lead < 0.4 ? 4 : 0) +
      (kind === 'reverb' && a.duration - a.tail > 0.8 ? 4 : 0)
    choices.push({
      kind,
      exit,
      entry,
      seconds,
      rate,
      glide,
      pivot,
      gain: 10 ** ((correction + recoverDb) / 20),
      ...(recoverDb > 0 ? { recoverDb } : {}),
      release: clamp(2 + Math.abs(correction + recoverDb) * 1.25, 2, 9.5),
      score,
      clash,
      lead,
      beat: fullBeat
    })
  }
  if (trace) trace.sync = 'tempo'
  if (
    A.stable &&
    B.stable &&
    Math.min(A.confidence, B.confidence) >= 0.55 &&
    A.bars.length >= 8 &&
    B.bars.length >= 8 &&
    fullBeat &&
    B.bpm > 0
  ) {
    if (trace) trace.sync = 'deviation'
    const rate = [0.5, 1, 2]
      .map((m) => A.bpm / (B.bpm * m))
      .sort((x, y) => Math.abs(x - 1) - Math.abs(y - 1))[0]
    if (Math.abs(rate - 1) <= (p.mixStretch ? p.mixDeviation / 100 : 0.008) + 1e-6) {
      if (trace) trace.sync = 'grid'
      const ratio = p.mixStretch ? rate : 1
      const entries = B.bars.filter(
        (t) => t <= (p.mixSkipIntro ? Math.min(b.duration * 0.4, b.head + 12) : 0.08)
      )
      // Keep the first pickup notes by offsetting the outgoing grid when intro skipping is off.
      if (!entries.length) entries.push(B.bars[0])
      for (const t of entries)
        for (const bar of A.bars) {
          const pickup = p.mixSkipIntro ? 0 : t / ratio
          for (const count of [16, 8, 4, 3, 2, 1]) {
            const len = count * 4 * fullBeat
            for (const kind of ['beat', 'bars'] as const) {
              if (kind === 'bars' && !p.mixBass) continue
              offer(kind, bar - pickup, p.mixSkipIntro ? t : 0, len + pickup, ratio)
            }
          }
          if (p.mixBass)
            for (const beats of [8, 4, 2])
              offer('beats', bar - pickup, p.mixSkipIntro ? t : 0, beats * fullBeat + pickup, ratio)
        }
    }
  }
  const length = Math.min(limit, p.crossfadeSeconds)
  const lead = Math.max(0, b.head - start)
  for (const seconds of [
    length,
    Math.min(limit, 8),
    Math.min(length, 2),
    Math.min(length, 1),
    0.7,
    ...(p.mixVocals ? [lead >= 0.4 ? 0.12 : 0.2] : [])
  ]) {
    const overlap = Math.min(limit, lead + seconds)
    offer('playOut', a.tail - overlap, start, overlap)
    if (a.tail - overlap >= 0 && a.levels[Math.floor(a.tail * 10) - 4] < -65)
      offer('playOut', a.tail - overlap - 0.5, start, overlap)
    if (p.mixTail) offer('reverb', a.tail - overlap, start, overlap)
  }
  // If vocal evidence extends past the estimated tail, retain the entire
  // recording and offer a short handover instead of losing the plan.
  for (const active of [length, 1, 0.7]) {
    const span = Math.min(limit, active + b.head + (a.duration - a.tail))
    offer('crossfade', a.duration - span, 0, span)
  }
  const least = Math.min(...choices.map((c) => c.clash))
  const ranked = choices
    .filter((c) => c.clash <= least + 0.095)
    .sort((x, y) => y.score - x.score || y.seconds - x.seconds)
  if (trace) {
    reject('collision', choices.length - ranked.length)
    if (choices.some((c) => ['beat', 'bars', 'beats'].includes(c.kind))) trace.sync = undefined
    const seen = new Set<MixKind>()
    for (const { kind, score, seconds, clash, exit, entry, rate } of ranked) {
      if (seen.has(kind)) continue
      seen.add(kind)
      trace.top.push({ kind, score, seconds, clash, exit, entry, rate })
      if (seen.size === 3) break
    }
  }
  const best = ranked[0]
  if (best && p.mixStems) {
    // Encode only the audible plan, never an entire recording or the candidate set.
    const envelope = (f: MixFeatures, start: number, rate: number) => {
      let data = ''
      for (let i = 0; i <= Math.ceil(best.seconds * 10); i++) {
        const frame = Math.floor(start * 10 + i * rate)
        const level = p.mixVocals ? clamp(f.vocals[frame] ?? 0, 0, 1) : 0
        const mask = f.vocalMask
        const bands = p.mixVocals && mask && mask.rows[frame - mask.start]
        data += Math.round(level * 15).toString(16) + (bands || '--------')
      }
      return data
    }
    best.stems = [envelope(a, best.exit, 1), envelope(b, best.entry, best.rate)]
  }
  return best
}

export function mixFrame(plan: MixDecision, progress: number) {
  const t = clamp(progress, 0, 1)
  const smooth = t * t * (3 - 2 * t)
  const a = plan.glide ? plan.rate ** -smooth : 1
  const b = a * plan.rate
  const lead = (plan.lead ?? 0) / Math.max(0.01, plan.seconds)
  const fade = clamp((t - lead) / (1 - lead), 0, 1)
  const beat = plan.kind === 'beat'
  const out = Math.cos(Math.PI * 0.5 * (beat ? Math.max(0, (fade - plan.pivot) / (1 - plan.pivot)) : fade))
  const into = Math.sin(Math.PI * 0.5 * (beat ? Math.min(1, fade / plan.pivot) : fade))
  // Preserve headroom around a two-deck handover.
  const norm = Math.max(1, Math.hypot(out, into))
  const remaining = 1 - fade * fade * (3 - 2 * fade)
  const gain = plan.recoverDb ? plan.gain * 10 ** ((-remaining * plan.recoverDb) / 20) : plan.gain
  return { a, b, out: out / norm, into: (into * gain) / norm }
}
