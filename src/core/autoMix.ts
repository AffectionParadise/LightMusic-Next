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
  release: number
  score: number
  clash: number
  beat: number
}
export type MixView = {
  session: number
  key: string
  status: 'analyzing' | 'unavailable' | 'ready' | 'unsupported' | 'late'
  plan?: MixDecision
  bpm?: number[]
  models?: string[]
}
export function addLyrics(f: MixFeatures, lines: Line[]) {
  const vocals = f.vocals.slice()
  for (const [i, line] of lines.entries()) {
    if (line.time < 0 || line.kind || !line.text.trim()) continue
    const end =
      line.endTime ?? line.words.at(-1)?.endTime ?? Math.min(line.time + 5, lines[i + 1]?.time ?? Infinity)
    for (let j = Math.max(0, Math.floor(line.time * 10)); j < Math.min(vocals.length, end * 10); j++)
      vocals[j] = 1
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

export function planAutoMix(
  a: MixFeatures,
  b: MixFeatures,
  p: Prefs,
  album = false,
  sections: SongSection[] = [],
  previous?: MixKind
): MixDecision | undefined {
  if (Math.min(a.tail - a.head, b.tail - b.head) < 8 || Math.min(a.level, b.level) < -65) return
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
  if (p.mixAlbum && album && a.duration - a.tail + b.head < 0.4) return { ...base, kind: 'gapless' }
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
    if (
      seconds > limit + 0.01 ||
      seconds < 0.65 ||
      exit < Math.max(a.duration * 0.5, a.tail - 60) ||
      exit + seconds > a.duration + 0.04 ||
      entry < 0 ||
      entry + seconds * rate > b.duration * 0.65 ||
      entry > (p.mixSkipIntro ? b.duration * 0.4 : 0.08)
    )
      return
    const synchronized = kind === 'beat' || kind === 'bars' || kind === 'beats'
    const trim = Math.max(0, a.tail - exit - seconds)
    if (trim > (dj ? 16 : 6) || (p.mixProtect && exit + seconds < protection - 0.05)) return
    let clash = 0,
      last = 0,
      crowd = 0,
      lost = 0
    for (let i = 0; i < seconds * 10; i++) {
      const x = Math.floor(exit * 10 + i),
        y = Math.floor(entry * 10 + i * rate)
      const va = a.vocals[x] || 0,
        vb = b.vocals[y] || 0
      if (va > 0.6) last = i / 10
      // Spectral activity alone cannot prove two singers overlap.
      const evidence = Math.min(va, vb)
      clash += 0.1 * (evidence > 0.45 ? evidence : 0) * clashWeight
      if (a.levels[x] > a.level && b.levels[y] > b.level) crowd++
    }
    for (let i = Math.ceil((exit + seconds) * 10); i < a.vocals.length; i++) if (a.vocals[i] > 0.6) lost++
    for (let i = 0; i < entry * 10; i++) if (b.vocals[i] > 0.6) lost++
    if (p.mixVocals && lost > 2) return
    const localA = db(a, Math.max(0, exit + seconds - 10), 10),
      localB = db(b, entry, 8)
    const diff = localA - localB
    const correction = p.mixLevel ? clamp(diff, -6, 6) : 0
    const pivot = p.mixVocals ? clamp(last / seconds + 0.06, 0.5, 0.9) : 0.5
    const glide =
      p.mixGlide &&
      p.mixStretch &&
      Math.abs(rate - 1) > 0.001 &&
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
      (synchronized && seconds < 3 ? 3 : 0) +
      (kind === 'reverb' && a.duration - a.tail > 0.8 ? 4 : 0)
    choices.push({
      kind,
      exit,
      entry,
      seconds,
      rate,
      glide,
      pivot,
      gain: 10 ** (correction / 20),
      release: clamp(2 + Math.abs(correction) * 1.25, 2, 9.5),
      score,
      clash,
      beat: fullBeat
    })
  }
  if (
    A.stable &&
    B.stable &&
    Math.min(A.confidence, B.confidence) >= 0.55 &&
    A.bars.length >= 8 &&
    B.bars.length >= 8 &&
    fullBeat &&
    B.bpm > 0
  ) {
    const rate = [0.5, 1, 2]
      .map((m) => A.bpm / (B.bpm * m))
      .sort((x, y) => Math.abs(x - 1) - Math.abs(y - 1))[0]
    if (Math.abs(rate - 1) <= (p.mixStretch ? p.mixDeviation / 100 : 0.008) + 1e-6) {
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
  for (const seconds of [length, Math.min(limit, 8), Math.min(length, 2), Math.min(length, 1)]) {
    offer('playOut', a.tail - seconds, start, seconds)
    if (p.mixTail) offer('reverb', a.tail - seconds, start, seconds)
  }
  offer('crossfade', a.duration - length, 0, length)
  const least = Math.min(...choices.map((c) => c.clash))
  const ranked = choices
    .filter((c) => c.clash <= least + 0.25)
    .sort((x, y) => y.score - x.score || y.seconds - x.seconds)
  return ranked[0]
}

export function mixFrame(plan: MixDecision, progress: number) {
  const t = clamp(progress, 0, 1)
  const smooth = t * t * (3 - 2 * t)
  const a = plan.glide ? plan.rate ** -smooth : 1
  const b = a * plan.rate
  const beat = plan.kind === 'beat'
  const out = Math.cos(Math.PI * 0.5 * (beat ? Math.max(0, (t - plan.pivot) / (1 - plan.pivot)) : t))
  const into = Math.sin(Math.PI * 0.5 * (beat ? Math.min(1, t / plan.pivot) : t))
  // Preserve headroom around a two-deck handover.
  const norm = Math.max(1, Math.hypot(out, into))
  return { a, b, out: out / norm, into: (into * plan.gain) / norm }
}
