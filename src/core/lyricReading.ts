import type { Prefs, State } from '../shared/model'
import type { Line } from './lyrics'
import { duetHold } from './motion'

export type LyricTrack = 'text' | 'roman' | 'sub'
export type ReadingLine = Line & { singer?: 'male' | 'female' | 'both' }
type Display = Pick<Prefs, 'translation' | 'romaji' | 'lyricHideOriginal' | 'lyricReadingFirst'>
const singerTag = /^\p{Script=Han}[:：]$/u

// Some word-timed files put a singer cue on its own timestamp. A complete
// pair of plain labels is required. Never reinterpret authored vocal parts.
function singerAt(lines: Line[], index: number): ReadingLine['singer'] {
  const tag = lines[index]
  const match = /^([男女合])[:：]$/u.exec(tag.text)
  if (!match || !tag.words.length || tag.words.length > 2 || tag.sub || tag.roman ||
    tag.kana || tag.before || tag.after || tag.furigana) return
  const next = lines[index + 1]
  if (!next?.words.length || next.time <= tag.time || lines[index - 1]?.time === tag.time ||
    lines[index + 2]?.time === next.time || singerTag.test(next.text)) return
  const end = Math.max(...tag.words.map(w => w.endTime))
  if (Math.round((end - next.time) * 1000) !== 0 || (tag.endTime ?? end) > next.time + 0.0005) return
  return match[1] === '男' ? 'male' : match[1] === '女' ? 'female' : 'both'
}

export function duetLines(lines: Line[]): ReadingLine[] {
  if (lines.some(l => l.agent || l.side || l.backing?.length)) return lines
  const roles = new Map<number, ReadingLine['singer']>()
  const solos = new Set<ReadingLine['singer']>()
  for (let i = 0; i < lines.length; i++) {
    if (!singerTag.test(lines[i].text)) continue
    const role = singerAt(lines, i)
    if (!role) return lines
    roles.set(i, role)
    if (role !== 'both') solos.add(role)
  }
  if (solos.size !== 2) return lines
  const first = solos.values().next().value
  const result: ReadingLine[] = []
  let singer: ReadingLine['singer']
  for (const [i, line] of lines.entries()) {
    const role = roles.get(i)
    if (role) {
      singer = role
      continue
    }
    if (!line.words.length) singer = undefined
    if (!singer) result.push(line)
    else result.push({ ...line, singer, side: singer === 'both' ? undefined : singer === first ? 'start' : 'end' })
  }
  return result
}

// Delay only the visual handoff. Both singers still use their source word times.
export function duetDelay(lines: ReadingLine[], index: number, hold?: number, duration?: number) {
  const line = lines[index]
  const previous = lines[index - 1]
  if (!line?.singer || !line.side || !previous?.singer || !previous.side || line.side === previous.side)
    return 0
  const end = previous.words.at(-1)?.endTime
  if (end === undefined || Math.round(((previous.endTime ?? end) - line.time) * 1000) > 0) return 0
  const gap = Math.round((line.time - end) * 1000)
  if (gap < 0 || gap > 70) return 0
  const available = Math.round(((lines[index + 1]?.time ?? Infinity) - line.time) * 1000)
  return duetHold(previous.words.length, line.words.length, available, hold, duration)
}

export function lyricLoadState(s: Pick<State, 'loadingLyrics' | 'lyricLookup'>, now = Date.now()) {
  if (s.loadingLyrics) return 'loading'
  const results = Object.values(s.lyricLookup ?? {})
  if (results.includes('timeout') || results.includes('error')) return 'failed'
  if (results.some((result) => typeof result === 'object' && result.pausedUntil > now)) return 'paused'
  return 'empty'
}

// Decide independently for each voice. Keep the source cue intact for copy,
// edits, desktop rendering, and the original seek target.
export function lyricTracks(line: Line, prefs: Display): LyricTrack[] {
  if (line.kind === 'instrumental') return ['text']
  const tracks: LyricTrack[] = []
  if (prefs.romaji && line.roman?.trim()) tracks.push('roman')
  if (prefs.translation && line.sub?.trim()) tracks.push('sub')
  if (prefs.lyricHideOriginal && tracks.length) return tracks
  tracks.splice(prefs.lyricReadingFirst && tracks[0] === 'roman' ? 1 : 0, 0, 'text')
  return tracks
}

export function trackWords(line: Line, track: LyricTrack) {
  return track === 'text' ? line.words : track === 'roman' ? line.romanWords : line.subWords
}

export function timingMode(
  line: Line,
  prefs: Display & Pick<Prefs, 'wordByWord' | 'simulateLyrics'>
) {
  if (line.time < 0) return 'plain'
  if (line.kind === 'instrumental') return 'wait'
  const primary = lyricTracks(line, prefs)[0]
  if (trackWords(line, primary)?.length) return prefs.wordByWord ? 'words' : 'wordsOff'
  if (primary === 'text' && prefs.wordByWord && prefs.simulateLyrics && line.text.length <= 4096)
    return 'simulated'
  return 'line'
}

// A short singer tag can be a separate timed row just before the vocal.
// Move once to the phrase while keeping each row's own clock and seek target.
export function lyricScrollTarget(lines: Line[], anchor: number, tail: number) {
  const tag = lines[anchor]
  const phrase = lines[anchor + 1]
  if (
    anchor !== tail ||
    !tag?.words.length ||
    !phrase?.words.length ||
    tag.words.length > 2 ||
    !singerTag.test(tag.text) ||
    singerTag.test(phrase.text) ||
    tag.agent || phrase.agent || tag.backing?.length || phrase.backing?.length ||
    lines[anchor - 1]?.time === tag.time ||
    lines[anchor + 2]?.time === phrase.time
  ) return anchor
  // Compare the source's integer milliseconds, including abutting word ends.
  const gapMs = Math.round((phrase.time - tag.time) * 1000)
  const end = Math.max(tag.endTime ?? tag.time, ...tag.words.map(w => w.endTime))
  return gapMs > 0 && gapMs <= 70 && Math.round((end - phrase.time) * 1000) <= 0 ? anchor + 1 : anchor
}

// Invisible instrumental placeholders must not dim the next readable line.
export function lyricDepths(lines: Line[], focus: Set<number>) {
  const depths = new Uint8Array(lines.length).fill(4)
  for (const start of focus) {
    depths[start] = 0
    for (const step of [-1, 1]) {
      let distance = 0
      for (let i = start + step; i >= 0 && i < lines.length && distance < 3; i += step) {
        if (focus.has(i)) break
        if (lines[i].kind !== 'instrumental') distance++
        depths[i] = Math.min(depths[i], Math.max(1, distance))
      }
    }
  }
  return depths
}

export type Band = { top: number; bottom: number }

// Use the normal fade margins when possible. On a short stage give them
// back before allowing a singing line to leave the viewport.
export function lyricPosition(height: number, preferred: number, first: Band, last: Band, margin = 0.23) {
  const span = last.bottom - first.top
  const top = span <= height ? first.top : last.top
  const space = Math.max(0, (height - (last.bottom - top)) / 2)
  const inset = Math.min(height * margin, space)
  const lower = last.bottom - height + inset
  const upper = top - inset
  return {
    scroll: Math.max(0, Math.min(upper, Math.max(lower, preferred))),
    // A small guard protects glyphs during lift and subpixel rounding.
    fade: Math.max(0, Math.min(height * 0.21, inset - 8))
  }
}
