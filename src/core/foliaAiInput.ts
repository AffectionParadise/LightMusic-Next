import { brightness } from './palette'
import type { FoliaAiTheme } from '../shared/foliaAi'
import type { LyricSegmentEntry } from './lyricSegmentation'
import type { State, Track } from '../shared/model'

// A missing sidecar, untimed text, or a synthetic interlude is not a whole-song
// instrumental flag. Wait for the decoder to finish and use explicit tags only.
export function instrumentalThemeTitle(
  song: Track | undefined,
  state: Pick<State, 'lines' | 'loadingLyrics' | 'lyricGraphic'>
) {
  if (!song || song.video || state.loadingLyrics !== false || state.lines.length || state.lyricGraphic ||
      !/^(?:纯音乐|純音樂|instrumental)$/i.test(song.genre?.trim() ?? '')) return ''
  // A local display title can be a filename. Do not send that fallback as a prompt.
  if (song.filename && !song.tagTitle?.trim() && !song.matchedFields?.includes('title')) return ''
  const title = song.title.trim()
  if (!title || /[\\/\p{Cc}]|(?:file|data|blob|mailto):|[?&](?:token|key|signature)=/iu.test(title)) return ''
  return title.slice(0, 256)
}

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

export function foliaPrompt(task: 'segmentation' | 'theme', input: { lines?: string[]; title?: string; lyric?: string }) {
  if (task === 'segmentation') {
    return [
      '你是歌词分词器。只返回 JSON，不要 Markdown，不要解释。',
      '输出格式必须是 {"lines":[["词组1","词组2"], ...]}。',
      '每一行必须按输入顺序返回，拼接后逐字等于原文。不得改字、删标点、合并或跨行借字。',
      JSON.stringify({ lines: input.lines ?? [] })
    ].join('\n')
  }
  return [
    '你是歌曲主题设计器。只返回 JSON，不要 Markdown，不要解释。',
    '返回 {"light":{...},"dark":{...}}。两套均包含 name、background、textPrimary、accent、lyricHighlight、spectrum、mode。',
    '颜色须为 #RRGGBB，mode 分别为 LIGHT 和 DARK。正文与背景对比度至少 4.5，歌词高亮至少 3。',
    '可选 fontStyle 为 sans、serif、mono，animationIntensity 为 calm、normal、chaotic。',
    '每套可附 wordColors 数组，每项为 {"word":"歌词原文中的短词","color":"#RRGGBB"}。lyricsIcons 数组可选 Star、Heart、Moon、Sun、Music。',
    JSON.stringify({ title: input.title ?? '', lyric: input.lyric ?? '' })
  ].join('\n')
}
