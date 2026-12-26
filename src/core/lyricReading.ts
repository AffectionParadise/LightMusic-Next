import type { Prefs, State } from '../shared/model'
import type { Line } from './lyrics'

export type LyricTrack = 'text' | 'roman' | 'sub'
type Display = Pick<Prefs, 'translation' | 'romaji' | 'lyricHideOriginal' | 'lyricReadingFirst'>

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
export function lyricPosition(height: number, preferred: number, first: Band, last: Band, wide = false) {
  const span = last.bottom - first.top
  const top = span <= height ? first.top : last.top
  const space = Math.max(0, (height - (last.bottom - top)) / 2)
  const inset = Math.min(height * (wide ? 0.19 : 0.23), space)
  const lower = last.bottom - height + inset
  const upper = top - inset
  return {
    scroll: Math.max(0, Math.min(upper, Math.max(lower, preferred))),
    // A small guard protects glyphs during lift and subpixel rounding.
    fade: Math.max(0, Math.min(height * 0.21, inset - 8))
  }
}
