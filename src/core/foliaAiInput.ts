import { brightness } from './palette'
import type { FoliaAiTheme } from '../shared/foliaAi'
import type { LyricSegmentEntry } from './lyricSegmentation'

export const wordStyles = new Set([
  'classic',
  'hanabi',
  'lumiere',
  'metaphor',
  'nebbia',
  'partita',
  'sonnet',
  'tempera'
])

export function autoSegmentable(style: string, lines: string[]) {
  if (!wordStyles.has(style)) return false
  const sung = lines.filter((line) => !/^[^:：]{1,32}[:：]/.test(line))
  const count = sung.filter((line) =>
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(line)
  ).length
  return count >= 2 && count >= sung.length * 0.2
}

export function segmentBatches(entries: LyricSegmentEntry[]) {
  if (!entries.length || entries.length > 512) return []
  const batches: string[][] = []
  const encoder = new TextEncoder()
  let size = 0
  for (const { line } of entries) {
    const bytes = encoder.encode(JSON.stringify(line.text)).byteLength + 1
    if (bytes > 16384) return []
    if (!batches.length || batches.at(-1)!.length === 100 || size + bytes > 16384) {
      if (batches.length === 6) return []
      batches.push([])
      size = 0
    }
    batches.at(-1)!.push(line.text)
    size += bytes
  }
  return batches
}

export function themeExcerpt(entries: LyricSegmentEntry[]) {
  let lyric = ''
  for (const { line } of entries) {
    if (lyric.length + line.text.length + (lyric ? 1 : 0) > 2000) break
    lyric += (lyric ? '\n' : '') + line.text
  }
  return lyric
}

export function readableSongTheme(
  theme: Pick<FoliaAiTheme, 'background' | 'textPrimary' | 'lyricHighlight'>
) {
  const bg = brightness(theme.background)
  const contrast = (color: number) => (Math.max(bg, color) + 0.05) / (Math.min(bg, color) + 0.05)
  return contrast(brightness(theme.textPrimary)) >= 4.5 && contrast(brightness(theme.lyricHighlight)) >= 3
}
