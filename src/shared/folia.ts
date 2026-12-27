import type { Line, timeline } from '../core/lyrics'
import { stageModes as effects } from './foliaPresentation'

/** Choose once per queue transition. The desktop and player consume the same concrete mode. */
export function nextFoliaStyle(current: string, random = Math.random, pool: readonly string[] = []) {
  if (current === 'normal') return current
  const choices = pool.length ? effects.filter(id => pool.includes(id)) : effects
  const candidates = choices.filter((id) => id !== current)
  return candidates[Math.floor(random() * candidates.length)] ?? current
}

export function supportsFolia(style: string) {
  return effects.includes(style)
}

// A reading-only row never acquires a playback position. Mixed lyrics keep
// their real clock on stage, with the prose available in the full reader.
export function foliaContent(lines: Line[]) {
  let timed = false
  let reading = false
  for (const line of lines) {
    if (line.before?.some(text => text.trim()) || line.after?.some(text => text.trim())) reading = true
    if (line.kind === 'instrumental' || !line.text.trim()) continue
    if (line.time >= 0 && Number.isFinite(line.time)) timed = true
    else reading = true
  }
  if (timed) return reading ? 'mixed' : 'timed'
  return reading ? 'reading' : 'empty'
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
function caption(value?: string) {
  const text = value?.replace(/\s+/g, ' ').trim() ?? ''
  if (text.length <= 36) return text
  let count = 0
  for (const { index } of graphemes.segment(text)) {
    if (++count === 36) return text.slice(0, index) + '…'
  }
  return text
}

// A short, display-only cycle for lyric-less tracks and live streams. Stretching
// a word across a whole track leaves some renderers on one glyph for minutes.
export function foliaPlaceholder(title?: string, artist?: string, album?: string) {
  const labels = new Set([caption(title) || 'LightMusic', caption(artist), caption(album)])
  labels.delete('')
  const lines: ReturnType<typeof timeline>['lines'] = Array.from(labels, (fullText, index) => {
    const startTime = index * 8
    return {
      id: String(index), fullText, startTime, endTime: startTime + 8,
      words: [{ text: fullText, startTime, endTime: startTime + 2 }],
      translation: undefined,
      romanization: undefined
    }
  })
  return { lines, duration: lines.length * 8 }
}
